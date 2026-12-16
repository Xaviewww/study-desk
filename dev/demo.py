"""Opens the app with an invented semester, to look at it and try things: python dev/demo.py
Add "empty" to start without any course. Changes stay in that window only and nothing is sent anywhere. The AI is a pretend one."""
from harness import *
with sync_playwright() as pw:
    b=browser(pw,headless='--check' in sys.argv); pg=b.new_page(viewport=dict(width=1280,height=800)) if '--check' in sys.argv else b.new_page(no_viewport=True)
    pg.add_init_script(mockOf({} if 'empty' in sys.argv else FULL)); pg.add_init_script(open(HERE+'/mock_ai.js',encoding='utf-8').read())
    pg.goto('http://127.0.0.1:8123/index.html'); print('Study Desk is open. Close its window to stop.')
    if '--check' in sys.argv: pg.wait_for_selector('.ev'); print('FAILED 0')
    else: pg.wait_for_event('close',timeout=0)
