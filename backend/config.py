import os
from datetime import timedelta
from dotenv import dotenv_values, load_dotenv

_BASE_DIR = os.path.dirname(__file__)
_ROOT_ENV = os.path.abspath(os.path.join(_BASE_DIR, "..", ".env"))
_BACKEND_ENV = os.path.join(_BASE_DIR, ".env")

def reload_env():
    load_dotenv(_ROOT_ENV, override=True)
    load_dotenv(_BACKEND_ENV, override=True)
    for _k, _v in dotenv_values(_ROOT_ENV).items():
        if _v and not os.environ.get(_k):
            os.environ[_k] = _v

reload_env()
E = os.getenv

def _db_uri():
    db_type = E("DB_TYPE", "").lower()
    pw = E("DB_PASSWORD", "")
    if db_type == "sqlite" or (db_type != "mysql" and pw in ("", "your_mysql_password")):
        db_path = os.path.join(os.path.dirname(__file__), "smart_crm.db").replace("\\", "/")
        return f"sqlite:///{db_path}"
    return (f"mysql+pymysql://{E('DB_USER','root')}:{pw}"
            f"@{E('DB_HOST','localhost')}:{E('DB_PORT','3306')}/{E('DB_NAME','smart_crm')}")

class Config:
    SECRET_KEY = E("SECRET_KEY", "dev")
    JWT_SECRET_KEY = E("JWT_SECRET_KEY", "dev-jwt")
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(hours=12)
    SQLALCHEMY_DATABASE_URI = _db_uri()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    CHURN_DAYS = int(E("CHURN_INACTIVE_DAYS", 90))
    BUSINESS_STATE = E("BUSINESS_STATE", "Tamil Nadu")
