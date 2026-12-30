

import os
import mysql.connector
from mysql.connector import Error
from dotenv import load_dotenv

load_dotenv()

def get_db_connection():
    try:
        connection = mysql.connector.connect(
            host=os.getenv("MYSQL_HOST", "localhost"),
            user=os.getenv("MYSQL_USER", "root"),
            password=os.getenv("MYSQL_PASSWORD"),
            database=os.getenv("MYSQL_DATABASE", "akshaya_vana"),
            port=int(os.getenv("MYSQL_PORT", "3306"))
        )

        if connection.is_connected():
            print("MySQL Database Connected Successfully!")
            return connection

    except Error as e:
        print("MySQL Connection Error:", e)
        return None
