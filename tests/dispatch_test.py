"""Exercise the one-pass scheduler on an isolated database and a loopback-only TLS server."""
import os, sys
from unittest.mock import patch
from mail_test import DeliveryTest, tls_sink
import dispatch_due
from delivery import Delivery

def check():
    t=DeliveryTest()
    t.setUp()
    try:
        # Make a historical fictional card and book it on the synthetic 2013 clock.
        t.now=1360000000.0
        t.seal()
        t.schedule()
        t.mail.close()
        with tls_sink(t.vault,'ssl') as inbox, patch.dict(os.environ,{'CAPSULE_MAIL_KEY':t.key.decode()}):
            with patch.object(sys, 'argv',['dispatch_due.py','--vault',str(t.vault)]):
                assert dispatch_due.main()==1 and not inbox
            with patch.object(sys, 'argv',['dispatch_due.py','--vault',str(t.vault),'--send-due']):
                assert dispatch_due.main()==0 and len(inbox)==1
                assert t.text in inbox[0].get_body().get_content().replace('\r\n','\n')
                assert dispatch_due.main()==0 and len(inbox)==1
        print('PASS: only the due worker submitted; no resend on restart, all SMTP traffic confined to loopback')
    finally:
        t.doCleanups()

if __name__=='__main__':
    check()
