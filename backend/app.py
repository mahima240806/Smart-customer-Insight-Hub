import os
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from sqlalchemy import event
from config import Config
from models import db
from routes import api
from gst import api_gst, migrate_gst_schema
from integrations import api_integrations, ensure_default_integrations
from inventory import api_inventory, migrate_inventory_schema

DIST_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist"))

def create_app():
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]
    CORS(app, origins=origins)
    db.init_app(app); JWTManager(app); app.register_blueprint(api); app.register_blueprint(api_gst); app.register_blueprint(api_integrations); app.register_blueprint(api_inventory)

    @app.get("/")
    @app.get("/<path:path>")
    def serve_frontend(path=""):
        if path.startswith("api/") or path == "api":
            return jsonify(success=False, message="Not found"), 404
        full = os.path.join(DIST_DIR, path)
        if path and os.path.isfile(full):
            return send_from_directory(DIST_DIR, path)
        if os.path.isfile(os.path.join(DIST_DIR, "index.html")):
            return send_from_directory(DIST_DIR, "index.html")
        return jsonify(success=False, message="Frontend not built"), 404

    @app.errorhandler(404)
    def nf(e): return jsonify(success=False, message="Not found"), 404
    @app.errorhandler(500)
    def se(e): return jsonify(success=False, message="Server error"), 500
    with app.app_context():
        if db.engine.dialect.name == "sqlite":
            @event.listens_for(db.engine, "connect")
            def _fk_on(conn, _):
                cur = conn.cursor(); cur.execute("PRAGMA foreign_keys=ON"); cur.close()
        db.create_all()
        migrate_gst_schema()
        migrate_inventory_schema()
        ensure_default_integrations()
    return app

app = create_app()
if __name__ == "__main__":
    app.run(port=5000, debug=True)
