"""Synthetic data; tests connect only to an ephemeral 127.0.0.1 SMTP sink."""
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
from email import policy
from email.parser import BytesParser
import hashlib
import ipaddress
import os
from pathlib import Path
import re
import secrets
import socketserver
import sqlite3
import ssl
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from delivery import BEIJING, Delivery, Fernet, SMTP, display, future_time


class Inbox:
    sender = 'sender@example.test'

    def __init__(self):
        self.messages = []
        self.offline = False

    def send(self, msg):
        if self.offline:
            raise OSError
        self.messages.append(msg)


def extract_otp(msg):
    return re.search(r'[0-9]{6}', msg.get_content())[0]


@contextmanager
def tls_sink(directory, mode):
    """Self-signed *ephemeral* certificate trusted only by test clients; no cleartext login."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, '127.0.0.1')])
    now = datetime.now(timezone.utc)
    certificate = (x509.CertificateBuilder().subject_name(subject).issuer_name(subject)
                   .public_key(key.public_key()).serial_number(x509.random_serial_number())
                   .not_valid_before(now - timedelta(hours=1)).not_valid_after(now + timedelta(hours=1))
                   .add_extension(x509.SubjectAlternativeName(
                       [x509.IPAddress(ipaddress.ip_address('127.0.0.1'))]), critical=False)
                   .sign(key, hashes.SHA256()))
    cert_file, key_file = directory/'loopback.crt', directory/'loopback.key'
    cert_file.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    key_file.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                         serialization.NoEncryption()))
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(cert_file), str(key_file))
    trust = ssl.create_default_context(cafile=str(cert_file))
    incoming = []

    class Sink(socketserver.BaseRequestHandler):
        def handle(self):
            sock = self.request
            sock.settimeout(4)
            if mode == 'ssl':
                sock = ctx.wrap_socket(sock, server_side=True)
            sock.sendall(b'220 loopback SMTP\r\n')
            src = sock.makefile('rb')
            authed = False
            try:
                while line := src.readline():
                    cmd = line.split(b' ', 1)[0].strip().upper()
                    if cmd == b'EHLO':
                        opt = b'AUTH PLAIN' if isinstance(sock, ssl.SSLSocket) else b'STARTTLS'
                        sock.sendall(b'250-loopback\r\n250 ' + opt + b'\r\n')
                    elif cmd == b'STARTTLS' and mode == 'starttls':
                        sock.sendall(b'220 Go ahead\r\n')
                        src.close()
                        sock = ctx.wrap_socket(sock, server_side=True)
                        src = sock.makefile('rb')
                    elif cmd == b'AUTH' and isinstance(sock, ssl.SSLSocket):
                        authed = True
                        sock.sendall(b'235 OK\r\n')
                    elif authed and cmd in (b'MAIL', b'RCPT'):
                        sock.sendall(b'250 OK\r\n')
                    elif authed and cmd == b'DATA':
                        sock.sendall(b'354 Continue\r\n')
                        lines = []
                        while (record := src.readline()) not in (b'.\r\n', b''):
                            lines.append(record[1:] if record.startswith(b'..') else record)
                        incoming.append(BytesParser(policy=policy.default).parsebytes(b''.join(lines)))
                        sock.sendall(b'250 Accepted\r\n')
                    elif cmd == b'QUIT':
                        sock.sendall(b'221 Bye\r\n')
                        return
                    else:
                        sock.sendall(b'530 TLS login required\r\n')
            finally:
                src.close()
                sock.close()

    with socketserver.TCPServer(('127.0.0.1', 0), Sink) as server:
        thread = threading.Thread(target=server.serve_forever, args=(.05,), daemon=True)
        thread.start()
        env = dict(CAPSULE_SMTP_HOST='127.0.0.1', CAPSULE_SMTP_PORT=str(server.server_address[1]),
                   CAPSULE_SMTP_USER='test', CAPSULE_SMTP_PASSWORD='synthetic-only',
                   CAPSULE_SMTP_FROM='sender@example.test', CAPSULE_SMTP_SECURITY=mode)
        try:
            with patch.dict(os.environ, env), patch('delivery.ssl.create_default_context', return_value=trust):
                yield incoming
        finally:
            server.shutdown()
            thread.join()


class DeliveryTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.vault = Path(self.temp.name)
        self.inbox = Inbox()
        self.key = Fernet.generate_key()
        self.now = datetime(2026, 12, 18, 15, 45, 37, tzinfo=BEIJING).timestamp()
        self.owner = secrets.token_hex(32)
        self.base = {'id': secrets.token_urlsafe(16), 'token': self.owner}
        self.addr = 'reader@example.test'
        self.text = '我不是不想再见，只是还没准备好。\n下次来江边吧！'
        self.perm = {'email': self.addr, 'consent': True}
        self.seal()
        self.mail = self.open()

    def seal(self):
        path = self.vault/(self.base['id']+'.bin')
        path.write_bytes(b'opaque')
        os.utime(path, (self.now, self.now))
        path.with_suffix('.owner').write_text(hashlib.sha256(self.owner.encode()).hexdigest(), 'ascii')
        self.due = future_time(self.now)

    def open(self, key=None, transport=None):
        m = Delivery(self.vault, key=key or self.key, transport=transport or self.inbox,
                     clock=lambda: self.now)
        self.addCleanup(m.close)
        return m

    def req(self, action, status=200, **kwargs):
        data = {**self.base, **(self.perm if action in ('code', 'schedule') else {}), **kwargs}
        result, obj = self.mail.handle('/api/mail/'+action, data)
        self.assertEqual(result, status, obj)
        self.assertEqual(obj['ok'], status == 200)
        return obj

    def request_code(self):
        self.req('code')
        return extract_otp(self.inbox.messages[-1])

    def schedule(self):
        code = self.request_code()
        out = self.req('schedule', code=code, body=self.text, due=0, sealed=0)
        self.assertEqual(out['state'], 'scheduled')
        self.assertEqual(out['due'], display(self.due))
        return code

    def test_disabled_offline_and_key_mismatch(self):
        self.assertFalse(self.open(key=Fernet.generate_key()).status()['enabled'])
        with patch.dict(os.environ, {'CAPSULE_MAIL_KEY': '', 'CAPSULE_SMTP_HOST': ''}):
            disabled = Delivery(self.vault)
            self.assertFalse(disabled.status()['enabled'])
            self.assertEqual(disabled.handle('/api/mail/code', {})[0], 503)
            self.assertFalse(Delivery(self.vault, key=self.key).status()['enabled'])
        self.inbox.offline = True
        self.req('code', 503)
        self.req('schedule', 400, code='123456', body=self.text)

    def test_calendar_and_leap_day(self):
        self.assertEqual(display(self.due), '2036-12-18T15:45:37+08:00')
        self.now = datetime(2028,2,29,0,5,20,tzinfo=BEIJING).timestamp()
        self.seal()
        self.schedule()
        self.assertEqual(display(self.due), '2038-02-28T00:05:20+08:00')
        self.now = self.due - .1
        self.assertEqual(self.mail.tick(),0)
        self.now = self.due
        self.assertEqual(self.mail.tick(),1)

    def test_owner_consent_and_injection(self):
        self.req('code',403,token=secrets.token_hex(32))
        self.req('status',403,id='../private')
        self.req('code',400,email='a@example.test\nBcc: victim@example.test')
        self.req('code',400,email='a@example.test,b@example.test')
        self.req('code',400,consent=1)
        self.req('schedule',400,code='111111',body=self.text)
        self.assertFalse(self.inbox.messages)
        pin = self.request_code()
        self.req('schedule',400,code=pin,consent=False,body=self.text)
        self.req('schedule',400,code=pin,email='other@example.test',body=self.text)
        self.req('schedule',400,code=pin,body='')
        self.assertEqual(self.req('status')['state'], 'none')

    def test_code_expiry_cooldown_and_attempts(self):
        pin = self.request_code()
        self.req('code',429)
        self.now += 600
        self.req('schedule',400,code=pin,body=self.text)
        pin = self.request_code()
        for _ in range(5):
            self.req('schedule',400,code=f'{(int(pin)+1)%1000000:06d}',body=self.text)
        self.req('schedule',400,code=pin,body=self.text)
        self.now += 61
        self.request_code()
        self.now += 61
        self.req('code',429)

    def test_encrypted_disk_idempotency_cancel_and_replay(self):
        pin = self.schedule()
        self.req('schedule',code=pin,body=self.text)
        self.req('schedule',409,code=pin,body='changed')
        self.req('cancel',403,token=secrets.token_hex(32))
        self.assertEqual(self.req('status')['masked'],'r***@example.test')
        raw = self.mail.db.read_bytes()
        for secret in [self.addr,self.text,self.owner]:
            self.assertNotIn(secret.encode(),raw)
        self.assertEqual(self.req('cancel')['state'],'cancelled')
        self.req('schedule',400,code=pin,body=self.text)
        self.now = self.due + 100
        self.assertEqual(self.open().tick(),0)
        self.assertEqual(len(self.inbox.messages),1)
        with closing(sqlite3.connect(self.mail.db)) as c, c:
            self.assertIsNone(c.execute('SELECT payload FROM jobs').fetchone()[0])

    def test_retry_and_restart_catchup(self):
        self.schedule()
        self.mail.close()
        self.now = self.due + 86400
        self.mail = self.open()
        self.inbox.offline = True
        self.assertEqual(self.mail.tick(),0)
        self.assertEqual(self.req('status')['state'],'retry')
        self.inbox.offline = False
        self.now += 59
        self.assertEqual(self.mail.tick(),0)
        self.now += 1
        self.assertEqual(self.open().tick(),1)
        self.assertEqual(self.mail.tick(),0)
        self.assertEqual(self.req('status')['state'],'sent')
        self.req('cancel',409)
        self.assertEqual(len(self.inbox.messages),2)

    def test_lease_and_parallel_workers(self):
        self.schedule()
        self.now = self.due
        self.assertIsNotNone(self.mail._claim())
        self.assertEqual(self.open().tick(),0)
        self.now += 1801
        from concurrent.futures import ThreadPoolExecutor
        workers = [self.open() for _ in range(4)]
        with ThreadPoolExecutor(max_workers=4) as pool:
            self.assertEqual(sum(pool.map(lambda v:v.tick(),workers)),1)
        self.assertEqual(len(self.inbox.messages),2)

    def test_sql_due_tampering_cannot_advance_encrypted_deadline(self):
        self.schedule()
        with closing(sqlite3.connect(self.mail.db)) as c, c:
            c.execute('UPDATE jobs SET due=0,next_try=0')
        self.assertEqual(self.mail.tick(),0)
        self.assertEqual(len(self.inbox.messages),1)

    def tls_case(self, mode):
        with tls_sink(self.vault, mode) as sink:
            self.mail = self.open(transport=SMTP())
            self.req('code')
            self.assertEqual(len(sink),1)
            self.assertNotIn(self.text,sink[0].get_content())
            self.req('schedule',code=extract_otp(sink[0]),body=self.text)
            self.now = self.due - 1
            self.assertEqual(self.mail.tick(),0)
            self.now = self.due + 1
            self.mail.start()
            for _ in range(100):
                if self.req('status')['state'] == 'sent':
                    break
                threading.Event().wait(.05)
            self.mail.close()
            self.assertEqual(self.req('status')['state'],'sent')
            self.assertEqual(len(sink),2)
            self.assertEqual(str(sink[1]['To']),self.addr)
            self.assertIn(self.text,sink[1].get_body().get_content().replace('\r\n','\n'))
            attachment = next(sink[1].iter_attachments())
            self.assertEqual(attachment.get_filename(),'letter-2026.txt')
            self.assertIn(self.text, attachment.get_payload(decode=True).decode('utf8'))

    def test_local_smtp_over_ssl(self):
        self.tls_case('ssl')

    def test_local_smtp_with_starttls(self):
        self.tls_case('starttls')


if __name__ == '__main__':
    unittest.main(verbosity=2)
