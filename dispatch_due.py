"""One worker pass for a scheduler on the same installation. No web listener, no AI."""
import argparse
from pathlib import Path
import sqlite3
import time
from contextlib import closing
from delivery import Delivery


def main():
    p=argparse.ArgumentParser(description="Check the encrypted queue. --send-due submits only due, verified mail.")
    p.add_argument("--vault",type=Path,default=Path(__file__).resolve().parent/"private")
    p.add_argument("--send-due",action="store_true")
    args=p.parse_args()
    db=args.vault/"delivery.sqlite3"
    if not db.is_file():
        print("No delivery database. No mail submitted.")
        return 0
    count=0
    if args.send_due:
        worker=Delivery(args.vault)
        try:
            if not worker.status()["enabled"]:
                print("Mail transport or key unavailable. No mail submitted.")
                return 2
            count=worker.tick(limit=32)
        finally:
            worker.close()
    with closing(sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True)) as conn:
        total=conn.execute("SELECT COUNT(*) FROM jobs WHERE state IN ('scheduled','retry','sending')").fetchone()[0]
        late=conn.execute("SELECT COUNT(*) FROM jobs WHERE state IN ('scheduled','retry','sending') AND due<?",(time.time()-600,)).fetchone()[0]
    print(f'accepted={count} pending={total} overdue_10m={late}')
    return 1 if late else 0


if __name__ == '__main__':
    raise SystemExit(main())
