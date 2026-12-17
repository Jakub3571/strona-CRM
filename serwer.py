# Lokalny serwer deweloperski dla strony (logika w cms_backend.py):
#   GET  -> serwuje pliki jak zwykle (katalogi -> index.html)
#   POST /cms/save, /cms/api/... -> panel CMS (treść, statystyki, blog)
#   POST /api/visit -> licznik odwiedzin
# Uruchomienie (w głównym folderze strony):  python serwer.py
# Strona: http://localhost:8000/   Panel CMS: http://localhost:8000/cms/
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIRequestHandler, WSGIServer, make_server

from cms_backend import application


class ThreadingWSGIServer(ThreadingMixIn, WSGIServer):
    daemon_threads = True


class QuietHandler(WSGIRequestHandler):
    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print("Strona:    http://localhost:8000/")
    print("Panel CMS: http://localhost:8000/cms/")
    make_server("127.0.0.1", 8000, application, ThreadingWSGIServer, QuietHandler).serve_forever()
