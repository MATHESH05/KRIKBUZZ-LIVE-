from getpass import getpass
from database import SessionLocal
from models import User
from auth import password_hash

email = "mathesh@gmail.com"

new_password = getpass("Enter your new password: ")
confirm_password = getpass("Confirm your new password: ")

if new_password != confirm_password:
    print("Passwords do not match.")
elif len(new_password) < 8:
    print("Password must contain at least 8 characters.")
else:
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()

        if not user:
            print("Account not found.")
        else:
            user.password_hash = password_hash.hash(new_password)
            db.commit()
            print("Password reset successfully!")
            print("Username:", user.username)
            print("Email:", user.email)
    finally:
        db.close()
