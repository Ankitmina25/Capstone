"""
extensions.py
Shared Flask extension instances to avoid __main__ double-import issues.
"""

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()
