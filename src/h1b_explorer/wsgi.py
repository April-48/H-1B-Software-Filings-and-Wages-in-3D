"""Optional WSGI entry point: h1b_explorer.wsgi:server."""

from h1b_explorer.web.app import create_app

server = create_app().server
