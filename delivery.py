"""Optional 10-year email escrow. SMTP secrets and the independent encryption key stay on the server."""
from contextlib import closing, contextmanager, suppress
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import format_datetime
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import smtplib
import sqlite3
import ssl
import threading
import time

try:
    from cryptography.fernet import Fernet, InvalidToken
except ImportError:
    Fernet = None
    InvalidToken = ValueError

BEIJING = timezone(timedelta(hours=8))
POLL_SECONDS = 30
LEASE_SECONDS = 1800
OTP_SECONDS = 600
ID = re.compile(r'[A-Za-z0-9_-]{22}')
TOKEN = re.compile(r'[0-9a-f]{64}')
ADDRESS = re.compile(r"[a-zA-Z0-9_+%-]+(?:\.[a-zA-Z0-9_+%-]+)*@"
                     r"(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}")


def future_time(sealed):
    """Ten calendar years from the server seal time, not 3650 days."""
    start = datetime.fromtimestamp(sealed, BEIJING)
    try:
        return start.replace(year=start.year + 10).timestamp()
    except ValueError:  # 29 February
        return start.replace(year=start.year + 10, day=28).timestamp()


def display(ts):
    return datetime.fromtimestamp(ts, BEIJING).isoformat(timespec='seconds')


def valid_email(addr):
    return (isinstance(addr, str) and len(addr) <= 254 and len(addr.split('@')[0]) <= 64
            and bool(ADDRESS.fullmatch(addr)))


def masked(addr):
    user, host = addr.rsplit('@', 1)
    return user[0] + '***@' + host


class SMTP:
    """Production transport: authenticated TLS only, a single verified recipient."""
    def __init__(self):
        cfg = {k: os.getenv('CAPSULE_SMTP_' + k, '') for k in
               ('HOST', 'USER', 'PASSWORD', 'FROM', 'SECURITY', 'PORT')}
        self.host, self.user, self.password = cfg['HOST'], cfg['USER'], cfg['PASSWORD']
        self.sender = cfg['FROM'] or self.user
        self.mode = (cfg['SECURITY'] or 'ssl').lower()
        self.port = int(cfg['PORT'] or ('465' if self.mode == 'ssl' else '587'))
        if not (self.host and self.user and self.password and valid_email(self.sender)
                and 1 <= self.port <= 65535 and self.mode in ('ssl', 'starttls')):
            raise ValueError('SMTP configuration incomplete')

    def send(self, msg):
        ctx = ssl.create_default_context()
        addr = str(msg['To'])
        if not valid_email(addr):
            raise ValueError('bad recipient')
        msg['From'] = self.sender
        if self.mode == 'ssl':
            client = smtplib.SMTP_SSL(self.host, self.port, timeout=12, context=ctx)
        else:
            client = smtplib.SMTP(self.host, self.port, timeout=12)
        try:
            if self.mode == 'starttls':
                client.starttls(context=ctx)
            client.login(self.user, self.password)
            if client.send_message(msg, self.sender, [addr]):
                raise smtplib.SMTPException('refused')
            # QUIT errors must not retry an already accepted delivery.
            with suppress(OSError):
                client.quit()
        finally:
            client.close()


class Refused(Exception):
    def __init__(self, status, message):
        self.status, self.message = status, message


class Delivery:
    def __init__(self, vault, *, key=None, transport=None, clock=time.time):
        self.vault = Path(vault)
        self.db = self.vault / 'delivery.sqlite3'
        self.clock = clock
        self.stop = threading.Event()
        self.worker = None
        self._available = False
        self.reason = '邮件投递尚未配置，信件仍可私密封存。'
        if Fernet is None:
            self.reason = '服务器需安装 cryptography 才能启用邮件。'
            return
        key = os.getenv('CAPSULE_MAIL_KEY') if key is None else key
        if not key:
            return
        try:
            if isinstance(key, str):
                key = key.encode('ascii')
            self.cipher = Fernet(key)
            self.mac_key = hmac.digest(key, b'mark33/delivery/hmac/v1', 'sha256')
        except (ValueError, TypeError):
            self.reason = '邮件托管密钥格式不正确。'
            return
        try:
            self.vault.mkdir(mode=0o700, parents=True, exist_ok=True)
            self._init_db()
        except (OSError, sqlite3.Error, InvalidToken, ValueError):
            self.reason = '邮件数据库不可用或托管密钥不匹配。'
            return
        self._available = True
        try:
            self.transport = transport if transport is not None else SMTP()
        except ValueError:
            self.reason = '服务端 SMTP 未完整配置，预约未启用。'
            return
        self.reason = ''

    @contextmanager
    def _db(self):
        with closing(sqlite3.connect(self.db, timeout=5)) as c:
            c.row_factory = sqlite3.Row
            c.execute('PRAGMA secure_delete=ON')
            c.execute('PRAGMA synchronous=FULL')
            with c:
                c.execute('BEGIN IMMEDIATE')
                yield c

    def _init_db(self):
        with self._db() as c:
            c.execute('CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY, test BLOB NOT NULL)')
            c.execute('INSERT OR IGNORE INTO meta VALUES (1,?)', (self.cipher.encrypt(b'mark33/v1'),))
            check = c.execute('SELECT test FROM meta WHERE id=1').fetchone()[0]
            if self.cipher.decrypt(check) != b'mark33/v1':
                raise ValueError
            c.execute('''CREATE TABLE IF NOT EXISTS jobs(
                id TEXT PRIMARY KEY, due REAL NOT NULL, state TEXT NOT NULL,
                payload BLOB, next_try REAL NOT NULL, tries INTEGER DEFAULT 0,
                lease TEXT, booked REAL NOT NULL, finished REAL)''')
            c.execute('CREATE INDEX IF NOT EXISTS pending ON jobs(state, next_try)')
            c.execute('''CREATE TABLE IF NOT EXISTS otp(
                id TEXT PRIMARY KEY, addr TEXT NOT NULL, proof TEXT NOT NULL,
                expires REAL NOT NULL, attempts INTEGER NOT NULL, active INTEGER DEFAULT 0)''')
            c.execute('CREATE TABLE IF NOT EXISTS limits(id TEXT, addr TEXT, requested REAL)')

    def status(self):
        return {'enabled': not self.reason, 'reason': self.reason}

    def _mac(self, value):
        return hmac.new(self.mac_key, value.encode('utf8'), hashlib.sha256).hexdigest()

    def _check_card(self, args):
        uid, token = args.get('id'), args.get('token')
        if (not isinstance(uid, str) or not ID.fullmatch(uid)
                or not isinstance(token, str) or not TOKEN.fullmatch(token)):
            raise Refused(403, '请先用取信码解锁本人信件。')
        try:
            owner = (self.vault / (uid + '.owner')).read_bytes()
            sealed = (self.vault / (uid + '.bin')).stat().st_mtime
        except OSError:
            raise Refused(403, '此卡片不支持预约，或信件不存在。')
        if not hmac.compare_digest(owner, hashlib.sha256(token.encode('ascii')).hexdigest().encode()):
            raise Refused(403, '请先用取信码解锁本人信件。')
        return uid, future_time(sealed)

    def handle(self, path, args):
        """POST only. Never accept a client-provided timestamp, SMTP host or envelope sender."""
        try:
            if path not in ('/api/mail/code', '/api/mail/schedule', '/api/mail/status', '/api/mail/cancel'):
                raise Refused(404, '未知的邮件操作。')
            action = path.rsplit('/', 1)[1]
            if self.reason and (not self._available or action not in ('status', 'cancel')):
                raise Refused(503, self.reason)
            if not isinstance(args, dict):
                raise Refused(400, '请求参数错误。')
            uid, due = self._check_card(args)
            if action in ('code', 'schedule'):
                addr = args.get('email')
                if not valid_email(addr) or args.get('consent') is not True:
                    raise Refused(400, '请填写本人有效邮箱，并单独同意邮件托管。')
                if action == 'code':
                    return self._issue(uid, addr, due)
                return self._schedule(uid, addr, due, args.get('code'), args.get('body'))
            with self._db() as c:
                job = self._job(c, uid)
                if action == 'cancel':
                    if job and job['state'] in ('sending', 'sent'):
                        raise Refused(409, '信件已经进入发送环节，无法撤销。')
                    c.execute('DELETE FROM otp WHERE id=?', (uid,))
                    if job:
                        c.execute("UPDATE jobs SET state='cancelled',payload=NULL,finished=? WHERE id=?",
                                  (self.clock(), uid))
                        job = self._job(c, uid)
                return 200, self._summary(job, due)
        except Refused as e:
            return e.status, {'ok': False, 'error': e.message}
        except (sqlite3.Error, InvalidToken, OSError, TypeError, ValueError, KeyError):
            return 503, {'ok': False, 'error': '邮件服务暂时不可用，请稍后重试。'}

    @staticmethod
    def _job(c, uid):
        return c.execute('SELECT * FROM jobs WHERE id=?', (uid,)).fetchone()

    def _summary(self, job, due):
        return {'ok': True, 'state': job['state'] if job else 'none',
                'due': display(job['due'] if job else due),
                'masked': masked(self._payload(job)['email']) if job and job['payload'] else ''}

    def _payload(self, row):
        obj = json.loads(self.cipher.decrypt(row['payload']))
        if (obj['id'] != row['id'] or obj['due'] != row['due']
                or future_time(obj['sealed']) != row['due'] or not valid_email(obj['email'])):
            raise ValueError('inconsistent encrypted payload')
        return obj

    def _issue(self, uid, addr, due):
        now = self.clock()
        if due <= now:
            raise Refused(409, '十周年已到，不再接受新预约。')
        tag = self._mac('recipient:' + addr.lower())
        code = f'{secrets.randbelow(1000000):06d}'
        proof = self._mac('code:' + uid + tag + code)
        with self._db() as c:
            job = self._job(c, uid)
            if job and job['state'] != 'cancelled':
                raise Refused(409, '已有预约，请先查看当前状态。')
            c.execute('DELETE FROM otp WHERE expires<=?', (now,))
            c.execute('DELETE FROM limits WHERE requested<=?', (now - 3600,))
            recent = c.execute('SELECT * FROM limits').fetchall()
            relevant = [r for r in recent if r['addr'] == tag or r['id'] == uid]
            if len(recent) >= 60 or len(relevant) >= 3 or any(now-r['requested'] < 60 for r in relevant):
                raise Refused(429, '验证码请求过于频繁，请稍后再试。')
            c.execute('INSERT INTO limits VALUES (?,?,?)', (uid, tag, now))
            c.execute('INSERT OR REPLACE INTO otp VALUES (?,?,?,?,5,0)', (uid, tag, proof, now + OTP_SECONDS))
        msg = EmailMessage()
        msg['Subject'] = '十年见 · 确认你的收信邮箱'
        msg['Date'] = format_datetime(datetime.fromtimestamp(now, BEIJING))
        msg['To'] = addr
        msg.set_content(f'你的验证码是：{code}。10 分钟内有效，切勿转发。\n'
                        '验证码只用于确认未来信件的收件邮箱。若非本人操作，请忽略本邮件。')
        try:
            self.transport.send(msg)
        except Exception:
            with self._db() as c:
                c.execute('DELETE FROM otp WHERE id=? AND proof=?', (uid, proof))
            raise Refused(503, '验证码未确认发出，请检查邮箱地址和服务器配置后重试。')
        with self._db() as c:
            n = c.execute('UPDATE otp SET active=1 WHERE id=? AND proof=? AND expires>?',
                          (uid, proof, self.clock())).rowcount
            if n != 1:
                raise Refused(409, '验证码已撤销或过期。')
        return 200, {'ok': True, 'due': display(due), 'masked': masked(addr)}

    def _schedule(self, uid, addr, due, code, body):
        if not (isinstance(body, str) and body.strip() and len(body) <= 3000 and '\x00' not in body):
            raise Refused(400, '请核对最终信件正文。')
        if not isinstance(code, str) or not re.fullmatch(r'[0-9]{6}', code):
            raise Refused(400, '请输入六位数字验证码。')
        now = self.clock()
        if due <= now:
            raise Refused(409, '十周年已到，不再接受新预约。')
        tag = self._mac('recipient:' + addr.lower())
        proof = self._mac('code:' + uid + tag + code)
        with self._db() as c:
            job = self._job(c, uid)
            if job and job['state'] != 'cancelled':
                if job['state'] == 'scheduled':
                    existing = self._payload(job)
                    if existing['email'] == addr and existing['body'] == body:
                        return 200, self._summary(job, due)  # repeat after HTTP response loss
                raise Refused(409, '已有预约，请先查看当前状态。')
            row = c.execute('SELECT * FROM otp WHERE id=?', (uid,)).fetchone()
            if not row or not row['active'] or row['expires'] <= now or row['attempts'] <= 0:
                raise Refused(400, '请先获取有效验证码。')
            if not hmac.compare_digest(proof, row['proof']):
                c.execute('UPDATE otp SET attempts=attempts-1 WHERE id=?', (uid,))
                # Return inside the transaction: the failed-attempt counter must commit.
                return 400, {'ok': False, 'error': '验证码或邮箱不匹配，请检查后重试。'}
            sealed = (self.vault / (uid + '.bin')).stat().st_mtime
            if future_time(sealed) != due:
                raise Refused(409, '封存记录已改变，请重新核对。')
            data = {'id': uid, 'email': addr, 'body': body, 'due': due, 'sealed': sealed}
            payload = self.cipher.encrypt(json.dumps(data, ensure_ascii=False).encode('utf8'))
            c.execute('DELETE FROM otp WHERE id=?', (uid,))
            c.execute("""INSERT OR REPLACE INTO jobs(id,due,state,payload,next_try,booked)
                         VALUES (?,?,'scheduled',?,?,?)""", (uid, due, payload, due, now))
            return 200, self._summary(self._job(c, uid), due)

    def _claim(self):
        with self._db() as c:
            now = self.clock()
            row = c.execute("""SELECT * FROM jobs WHERE state IN ('scheduled','retry','sending')
                             AND due<=? AND next_try<=? ORDER BY next_try,id LIMIT 1""",
                            (now, now)).fetchone()
            if not row:
                return None
            lease = secrets.token_hex(16)
            c.execute("""UPDATE jobs SET state='sending',next_try=?,lease=?,tries=tries+1
                         WHERE id=?""", (now + LEASE_SECONDS, lease, row['id']))
            return row, lease

    def _letter(self, job):
        obj = self._payload(job)
        start = datetime.fromtimestamp(obj['sealed'], BEIJING)
        finish = datetime.fromtimestamp(obj['due'], BEIJING)
        msg = EmailMessage()
        msg['To'] = obj['email']
        msg['Date'] = format_datetime(datetime.fromtimestamp(self.clock(), BEIJING))
        msg['Subject'] = f'十年见 · 一封来自 {start.year} 年的信'
        domain = self.transport.sender.rsplit('@', 1)[-1]
        msg['Message-ID'] = '<' + self._mac('letter:' + obj['id']) + '@' + domain + '>'
        text = (f'致 {finish.year} 年的我：\n\n' + obj['body']
                + f'\n\n—— 十年前的我\n{start:%Y.%m.%d}\n')
        msg.set_content(text)
        msg.add_attachment(text.encode('utf8'), maintype='text', subtype='plain',
                           params={'charset': 'utf-8'}, filename=f'letter-{start.year}.txt')
        return msg

    def tick(self, limit=16):
        """Claim each due job atomically. Do not hold SQLite locks while waiting for SMTP."""
        if self.reason:
            return 0
        accepted = 0
        for _ in range(limit):
            if self.stop.is_set():
                break
            claim = self._claim()
            if not claim:
                break
            job, lease = claim
            try:
                msg = self._letter(job)
                if self.clock() < job['due']:
                    raise ValueError('clock changed')
                self.transport.send(msg)
            except Exception:
                # No exception text is logged: SMTP errors can include the full destination.
                delays = (60, 300, 900, 3600, 6 * 3600, 86400)
                delay = delays[min(job['tries'], len(delays)-1)]
                with self._db() as c:
                    c.execute("""UPDATE jobs SET state='retry',next_try=?,lease=NULL
                                 WHERE id=? AND lease=?""", (self.clock()+delay, job['id'], lease))
            else:
                with self._db() as c:
                    c.execute("""UPDATE jobs SET state='sent',finished=?,lease=NULL,payload=NULL
                                 WHERE id=? AND lease=?""", (self.clock(), job['id'], lease))
                accepted += 1
        return accepted

    def _run(self):
        while not self.stop.is_set():
            try:
                self.tick()
            except (OSError, sqlite3.Error):
                pass
            self.stop.wait(POLL_SECONDS)

    def start(self):
        if not self.reason and not self.worker:
            self.worker = threading.Thread(name='mark33-mail', target=self._run, daemon=True)
            self.worker.start()

    def close(self):
        self.stop.set()
        if self.worker:
            self.worker.join(timeout=35)
