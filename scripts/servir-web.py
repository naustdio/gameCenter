#!/usr/bin/env python3
"""Servidor de desarrollo de web/ sin caché: los cambios se ven al recargar (Cmd+R).
Uso: python3 scripts/servir-web.py [puerto]   (por defecto 8000, escucha en toda la red local)"""
import functools, http.server, os, sys

class SinCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        super().end_headers()

puerto = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
web = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
http.server.ThreadingHTTPServer(('0.0.0.0', puerto), functools.partial(SinCache, directory=web)).serve_forever()
