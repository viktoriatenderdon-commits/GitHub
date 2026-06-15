#!/usr/bin/env python3
"""
Deploy script for B24 Doc Constructor to VibeCode.

Usage options:
  1. With personal API key (vibe_api_*):
     python3 deploy.py --key vibe_api_YOUR_KEY

  2. With OAuth session (after browser authorization):
     python3 deploy.py --session vibe_session_YOUR_SESSION

  3. Interactive OAuth flow (browser required):
     python3 deploy.py --oauth

Get your personal API key at: https://vibecode.bitrix24.tech/settings/keys
(Create a "Personal API key" with vibe_api_ prefix)
"""

import sys
import json
import time
import urllib.request
import urllib.error
import urllib.parse
import argparse
import os
import threading

APP_ID = "814fe3fa-f8eb-415f-a790-4d3a83f5bdf5"
APP_KEY = "vibe_app_local_6a2fa6d7ac64d5_33983338_hZzNJ5m332AHZjpIfv0wucHoscfA3u6Sh8S0K5IjmCI6oWSWGv_d63016"
API_BASE = "https://vibecode.bitrix24.tech"
SOURCE_VERSION_ID = "v8"  # Sources already uploaded (latest)

def api(method, path, data=None, api_key=None, session=None, timeout=60):
    url = f"{API_BASE}{path}"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["X-Api-Key"] = api_key
    if session:
        headers["Authorization"] = f"Bearer {session}"
    
    body = json.dumps(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        return json.loads(e.read())

def wait_for_server(server_id, api_key=None, session=None, timeout=300):
    print(f"  Ожидание готовности сервера (до {timeout}с)...")
    start = time.time()
    while time.time() - start < timeout:
        resp = api("GET", f"/v1/infra/servers/{server_id}", api_key=api_key, session=session)
        if resp.get("success"):
            s = resp["data"]
            status = s.get("status", "")
            bh = s.get("blackholeStatus", "")
            print(f"  Статус: {status} / BlackHole: {bh}")
            if status == "running" and bh == "CONNECTED":
                return s
        time.sleep(10)
    raise Exception("Сервер не стал готовым вовремя")

def get_session_via_oauth(port=8765):
    """Start local OAuth callback server and return session token"""
    import http.server
    import webbrowser
    
    oauth_code = [None]
    server_ready = threading.Event()
    
    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, *args): pass
        def do_GET(self):
            params = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(self.path).query))
            if 'code' in params:
                oauth_code[0] = params['code']
                self.send_response(200)
                self.send_header('Content-Type', 'text/html; charset=utf-8')
                self.end_headers()
                self.wfile.write(b'<html><body><h2>OK! Authorized successfully. Close this window.</h2></body></html>')
                threading.Thread(target=lambda: (time.sleep(1), httpd.shutdown()), daemon=True).start()
            else:
                self.send_response(404)
                self.end_headers()
    
    httpd = http.server.HTTPServer(('127.0.0.1', port), Handler)
    callback_url = f"http://localhost:{port}/callback"
    state = f"deploy_{int(time.time())}"
    
    authorize_url = (f"{API_BASE}/v1/oauth/authorize"
                     f"?app_key={APP_KEY}"
                     f"&redirect_uri={urllib.parse.quote(callback_url)}"
                     f"&state={state}")
    
    print(f"\nОткрывая браузер для авторизации...")
    print(f"Если браузер не открылся, перейдите по ссылке:\n{authorize_url}\n")
    
    webbrowser.open(authorize_url)
    
    print("Ожидание авторизации (3 минуты)...")
    httpd.timeout = 180
    
    start = time.time()
    while not oauth_code[0] and time.time() - start < 180:
        httpd.handle_request()
    
    if not oauth_code[0]:
        raise Exception("Авторизация не завершена")
    
    # Exchange code for session
    resp = api("POST", "/v1/oauth/token", {
        "app_key": APP_KEY,
        "code": oauth_code[0],
        "redirect_uri": callback_url
    })
    
    if not resp.get("success"):
        raise Exception(f"Ошибка обмена кода: {resp}")
    
    session = resp.get("access_token") or resp.get("data", {}).get("access_token")
    if not session:
        raise Exception(f"Сессия не получена: {resp}")
    
    print(f"Сессия получена!")
    return session

def deploy(api_key=None, session=None):
    print("=== Деплой B24 Doc Constructor на VibeCode ===\n")

    # Determine which key to use for API calls
    effective_api_key = api_key or APP_KEY
    
    print(f"App ID: {APP_ID}")
    print(f"Версия исходников: {SOURCE_VERSION_ID}\n")

    # 1. Create server
    print("Шаг 1: Создание сервера...")
    create_resp = api("POST", "/v1/infra/servers", {
        "provider": "bitrix-cloud",
        "name": "b24-doc-constructor",
        "plan": "bc-small",
        "region": "ru-central1-b"
    }, api_key=effective_api_key, session=session)
    
    if not create_resp.get("success"):
        print(f"ОШИБКА создания сервера: {create_resp}")
        sys.exit(1)
    
    server = create_resp["data"]
    server_id = server["id"]
    print(f"  Сервер создан: {server_id}")
    server = wait_for_server(server_id, api_key=effective_api_key, session=session)
    
    subdomain = server.get("subdomain", "")
    app_url = f"https://{subdomain}" if subdomain else ""
    print(f"  URL сервера: {app_url}\n")

    # 2. Deploy the application
    print("Шаг 2: Деплой приложения...")
    deploy_resp = api("POST", f"/v1/infra/servers/{server_id}/deploy", {
        "source": {"versionId": SOURCE_VERSION_ID},
        "runtime": "node20",
        "install": "cd server && npm install --production && cd ../client && npm install && npm run build",
        "start": "node server/index.js",
        "port": 3000,
        "env": {
            "NODE_ENV": "production",
            "PORT": "3000",
            "VIBE_API_KEY": APP_KEY,
            "ALLOW_NO_AUTH": "false",
            "APP_URL": app_url
        },
        "cleanDeploy": True
    }, api_key=effective_api_key, session=session, timeout=120)
    
    if not deploy_resp.get("success"):
        print(f"ОШИБКА деплоя: {deploy_resp}")
        sys.exit(1)
    
    print(f"  Деплой запущен!")
    time.sleep(60)
    
    # Check logs
    logs_resp = api("GET", f"/v1/infra/servers/{server_id}/logs?lines=20",
                    api_key=effective_api_key, session=session)
    if logs_resp.get("success"):
        lines = logs_resp.get("data", {}).get("lines", [])
        if lines:
            print("  Последние логи:")
            for line in lines[-8:]:
                print(f"    {line}")

    # 3. Update app URL
    print(f"\nШаг 3: Обновление URL приложения...")
    patch_resp = api("PATCH", f"/v1/apps/{APP_ID}", {
        "appUrl": app_url
    }, api_key=effective_api_key, session=session if session else None)
    
    if patch_resp.get("success"):
        print(f"  URL приложения обновлён: {app_url}")
    else:
        # Try with app key only
        patch_resp2 = api("PATCH", f"/v1/apps/{APP_ID}", {"appUrl": app_url}, api_key=APP_KEY)
        if patch_resp2.get("success"):
            print(f"  URL приложения обновлён: {app_url}")
        else:
            print(f"  Предупреждение: не удалось обновить URL ({patch_resp.get('error',{}).get('message','')})")

    # 4. Bind placements (if session available)
    if session or (api_key and api_key.startswith('vibe_api_')):
        print(f"\nШаг 4: Привязка размещений Битрикс24...")
        placements = [
            {"placement": "LEFT_MENU", "title": "Конструктор документов"},
            {"placement": "CRM_DEAL_DETAIL_TAB", "title": "Документы сделки"},
            {"placement": "CRM_CONTACT_DETAIL_TAB", "title": "Документы контакта"},
            {"placement": "CRM_COMPANY_DETAIL_TAB", "title": "Документы компании"},
        ]
        for p in placements:
            bind_resp = api("POST", "/v1/placements/bind", {
                "placement": p["placement"],
                "handler": f"{API_BASE}/v1/bitrix-handler",
                "title": p["title"],
                "appUrl": app_url
            }, api_key=APP_KEY, session=session)
            
            status = "✓" if bind_resp.get("success") else "✗"
            print(f"  {status} {p['placement']}")

    print(f"\n=== ДЕПЛОЙ ЗАВЕРШЁН ===")
    print(f"URL приложения: {app_url}")
    print(f"ID сервера: {server_id}")
    print(f"\nПриложение доступно в Битрикс24 через левое меню")
    print(f"и как вкладки в карточках сделок/контактов/компаний.")
    print(f"\nПри первом входе нажмите 'Привязать автоматически'")
    print(f"для завершения настройки интеграции.")

def main():
    parser = argparse.ArgumentParser(description="Deploy B24 Doc Constructor to VibeCode")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--key", help="Personal VibeCode API key (vibe_api_*)")
    group.add_argument("--session", help="OAuth session token (vibe_session_*)")
    group.add_argument("--oauth", action="store_true", help="Start interactive OAuth flow")
    parser.add_argument("--server-id", help="Use existing server ID (skip creation)")
    args = parser.parse_args()

    if args.oauth:
        session = get_session_via_oauth()
        deploy(session=session)
    elif args.session:
        deploy(session=args.session)
    elif args.key:
        if args.key.startswith('vibe_app_'):
            print("ОШИБКА: Используйте личный ключ (vibe_api_* или vibe_live_*), не ключ приложения (vibe_app_*)")
            print("Получите ключ: https://vibecode.bitrix24.tech/settings/keys")
            sys.exit(1)
        deploy(api_key=args.key)

if __name__ == "__main__":
    main()
