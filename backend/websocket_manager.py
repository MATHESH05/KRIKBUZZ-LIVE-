from collections import defaultdict
from fastapi import WebSocket


class ConnectionManager:

    def __init__(self):
        self.active_connections = defaultdict(list)

    async def connect(self, websocket: WebSocket, match_id: int):
        await websocket.accept()
        self.active_connections[match_id].append(websocket)

    def disconnect(self, websocket: WebSocket, match_id: int):
        connections = self.active_connections.get(match_id, [])

        if websocket in connections:
            connections.remove(websocket)

        if not connections:
            self.active_connections.pop(match_id, None)

    async def broadcast(self, message: dict, match_id: int):
        connections = self.active_connections.get(match_id, [])

        disconnected = []

        for connection in list(connections):
            try:
                await connection.send_json(message)
            except Exception:
                disconnected.append(connection)

        for connection in disconnected:
            self.disconnect(connection, match_id)


manager = ConnectionManager()