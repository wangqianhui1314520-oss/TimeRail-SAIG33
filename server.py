"""本地单机展台。聊天请求只进入内存；封存及可选的预约投递分开处理。"""
import argparse
import http.client
import socket
import base64
import json
import os
import re
import secrets
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from interview import Interview
from deepseek_api import CUSTOM_LIMIT, CloudError, DeepSeek, validate_text
from delivery import Delivery, future_time, display

ROOT = Path(__file__).resolve().parent
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/importer.css": ("importer.css", "text/css; charset=utf-8"),
    "/importer.js": ("importer.js", "text/javascript; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    **{"/"+n: (n, "text/javascript; charset=utf-8") for n in ("letter.js", "journey.js", "platform.js")},
    **{"/art/"+s+".svg": ("art/"+s+".svg", "image/svg+xml")
       for s in ("river", "night", "field","train","postman")},
}
CARD = re.compile(r"/c/([A-Za-z0-9_-]{22})")
BOX = re.compile(r"/api/box/([A-Za-z0-9_-]{22})")


def box_bytes(obj):
    if set(obj) != {"confirmed", "iv", "box"} or obj["confirmed"] is not True:
        raise ValueError
    iv = base64.b64decode(obj["iv"], validate=True)
    raw = base64.b64decode(obj["box"], validate=True)
    if len(iv) != 12 or not 32 <= len(raw) <= 8192:
        raise ValueError
    return iv+raw


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # No paths, text, or card IDs in access logs.
        pass

    def send(self, status, body, kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode("utf8")
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; base-uri 'none'; "
                         "frame-ancestors 'none'; form-action 'none'; object-src 'none'")
        self.end_headers()
        self.wfile.write(body)

    def valid(self):
        host = self.headers.get("Host", "").lower()
        origin = self.headers.get("Origin")
        return host in self.server.origins and (origin is None or origin == self.server.origins[host])

    def do_GET(self):
        if not self.valid():
            return self.send(403, {})
        path = urlsplit(self.path).path
        if CARD.fullmatch(path):
            path = "/"
        if path in ASSETS:
            fn, kind = ASSETS[path]
            return self.send(200, (ROOT/"web"/fn).read_bytes(), kind)
        if path == "/api/status":
            return self.send(200, {"app": "rail33", "ai": bool(self.server.model.ready),
                                   "mail": self.server.mail.status(), "deepseek": self.server.cloud.status()})
        if match := BOX.fullmatch(path):
            try:
                raw = (self.server.vault/(match[1]+".bin")).read_bytes()
            except OSError:
                return self.send(404, {})
            return self.send(200, {"iv": base64.b64encode(raw[:12]).decode(),
                                   "box": base64.b64encode(raw[12:]).decode()})
        return self.send(404, {})

    def do_POST(self):
        if not self.valid() or self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin":
            # Discard a bounded rejected body without decoding it. Otherwise WinSock
            # may reset the connection before the browser can read the 403.
            try:
                length = int(self.headers.get("Content-Length", 0))
                if 0 < length <= 16384:
                    self.connection.settimeout(1)
                    self.rfile.read(length)
            except (OSError, ValueError):
                pass
            return self.send(403, {})
        if self.headers.get_content_type() != "application/json":
            return self.send(415, {})
        try:
            n = int(self.headers.get("Content-Length", 0))
            if not 0 < n <= 16384:
                raise ValueError
            packet = self.rfile.read(n).decode("utf-8")
            obj = json.loads(packet)
            if not isinstance(obj, dict):
                raise ValueError
            if self.path in ("/api/interview", "/api/polish"):
                answers = obj.get("answers")
                polish = self.path == "/api/polish"
                custom = polish and obj.get("source") == "custom"
                cloud = obj.get("provider") == "deepseek"
                if cloud:
                    if obj.get("cloudConsent") is not True:
                        return self.send(403, {"error": "请先确认使用云端服务"})
                    fields = {"answers", "provider", "cloudConsent"}
                    if custom:
                        fields.add("source")
                    if set(obj) != fields:
                        raise ValueError
                    if not self.server.cloud.enabled or not self.headers.get("Origin"):
                        return self.send(403, {"error": "仅允许本机页面使用云端服务"})
                elif polish or set(obj) != {"answers"}:
                    raise ValueError
                if not isinstance(answers, list) or not 1 <= len(answers) <= 3:
                    raise ValueError
                if polish and len(answers) != (1 if custom else 3):
                    raise ValueError
                for a in answers:
                    validate_text(a, CUSTOM_LIMIT if custom else 180, custom=custom)
                failure = None
                if cloud:
                    try:
                        result = self.server.cloud.polish(answers) if polish else self.server.cloud.reply(answers)
                        return self.send(200, result)
                    except CloudError as exc:
                        if polish:
                            return self.send(503, {"error": str(exc)})
                        failure = str(exc)
                with self.server.inference:
                    result = self.server.model.reply(answers)
                result["provider"] = "qwen" if result["ai"] else "fixed"
                if failure:
                    result["cloudError"] = failure
                return self.send(200, result)
            if self.path.startswith("/api/mail/"):
                return self.send(*self.server.mail.handle(self.path, obj))
            if self.path == "/api/seal":
                owner = obj.pop("owner", None)
                if not isinstance(owner, str) or not re.fullmatch("[0-9a-f]{64}", owner):
                    return self.send(400, {})
                raw = box_bytes(obj)
                uid = secrets.token_urlsafe(16)
                self.server.vault.mkdir(mode=0o700, parents=True, exist_ok=True)
                with (self.server.vault/(uid+".bin")).open("xb") as f:
                    f.write(raw)
                with (self.server.vault/(uid+".owner")).open("x", encoding="ascii") as f:
                    f.write(owner)
                ts = (self.server.vault/(uid+".bin")).stat().st_mtime
                return self.send(201, {"id": uid, "due": display(future_time(ts))})
            return self.send(404, {})
        except (ValueError, TypeError, RecursionError):
            return self.send(400, {})
        except OSError:
            return self.send(503, {})


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False
    allow_reuse_port = False

    def server_close(self):
        if hasattr(self, "mail"):
            self.mail.close()
        super().server_close()

    def server_bind(self):
        if os.name == 'nt':
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def create_server(port, vault, model, public_origin="", *, allow_cloud=True):
    srv = LocalServer(("127.0.0.1", port), Handler)
    srv.vault, srv.model = Path(vault), model
    srv.inference = threading.Lock()
    # This exhibition server does not authenticate public visitors. Keep the paid API local.
    srv.cloud = DeepSeek(enabled=allow_cloud and not public_origin)
    srv.origins = {f"{name}:{srv.server_port}": f"http://{name}:{srv.server_port}"
                   for name in ("127.0.0.1", "localhost")}
    if public_origin:
        if not re.fullmatch(r"https://[a-z0-9.-]+(?::[0-9]+)?", public_origin):
            raise ValueError("CAPSULE_ORIGIN 需为不带路径的 HTTPS 源")
        srv.origins[urlsplit(public_origin).netloc] = public_origin
    srv.mail = Delivery(srv.vault)
    srv.mail.start()
    return srv


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=18836)
    parser.add_argument("--no-ai", action="store_true")
    parser.add_argument("--local-only", action="store_true", help="关闭所有 DeepSeek 调用")
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--vault", type=Path, default=ROOT/"private")
    parser.add_argument("--config", type=Path, default=ROOT/"model.json")
    args = parser.parse_args()
    if args.open:
        conn = http.client.HTTPConnection("127.0.0.1", args.port, timeout=.6)
        try:
            conn.request("GET", "/api/status")
            if json.loads(conn.getresponse().read(4096)).get("app") == "rail33":
                webbrowser.open(f"http://127.0.0.1:{args.port}/")
                return
        except (OSError, ValueError, AttributeError, http.client.HTTPException):
            pass
        finally:
            conn.close()
    enabled = json.loads(args.config.read_text("utf8"))["enabled"] is True and not args.no_ai
    model = Interview(enabled=enabled)
    try:
        with create_server(args.port, args.vault, model, os.getenv("CAPSULE_ORIGIN", ""),
                           allow_cloud=not (args.no_ai or args.local_only)) as srv:
            url = f"http://127.0.0.1:{srv.server_port}/"
            print(url, "Qwen 本地访谈" if model.ready else "固定问题模式", flush=True)
            if args.open:
                webbrowser.open(url)
            srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        model.close()


if __name__ == "__main__":
    main()
