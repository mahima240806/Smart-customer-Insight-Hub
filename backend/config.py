import os
from datetime import timedelta
from dotenv import load_dotenv
load_dotenv(override=True)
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
