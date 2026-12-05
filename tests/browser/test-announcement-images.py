import functools
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = ThreadingHTTPServer(
    ('127.0.0.1', 0),
    functools.partial(QuietHandler, directory=sys.argv[1]),
)
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}/?announcement-images'
baseline = '--baseline' in sys.argv
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=os.environ.get('ELOMARA_TEST_CHROMIUM', '/usr/bin/chromium'),
        headless=True,
        args=['--no-sandbox'],
    )
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.add_init_script('const timer=setTimeout;window.setTimeout=(fn,ms,...args)=>timer(fn,ms===5600?0:ms,...args)')
    page.goto(base + '&scenario=feedback-resident')
    expect(page.get_by_text('آخر الإعلانات')).to_be_visible()
    if baseline:
        page.wait_for_function('window.mock.imageRequests?.length === 2')
    assert page.evaluate('window.mock.imageRequests?.length ?? 0') == (2 if baseline else 0)

    page.get_by_role('button', name='عرض كل الإعلانات').click()
    expect(page.get_by_role('img', name='صورة الإعلان: إعلان مصور')).to_be_visible()
    expect(page.get_by_text('إعلان خاص')).to_have_count(0)
    expected = 2 if baseline else 1
    assert page.evaluate('window.mock.imageRequests.length') == expected
    if not baseline:
        assert page.evaluate('window.mock.imageRequests[0]') == {
            'id': 'image-a', 'building_id': 'resident-building', 'image_version': 'v1',
        }
    page.go_back()
    page.get_by_role('button', name='عرض كل الإعلانات').click()
    expect(page.get_by_role('img', name='صورة الإعلان: إعلان مصور')).to_be_visible()
    assert page.evaluate('window.mock.imageRequests.length') == expected
    if not baseline:
        page.evaluate("window.mock.entities.announcements[0].image_version = 'v2'")
        page.locator('#resident-refresh-button').click()
        page.wait_for_function("window.mock.imageRequests.at(-1).image_version === 'v2'")
        expect(page.get_by_role('img', name='صورة الإعلان: إعلان مصور')).to_be_visible()
        assert page.evaluate('window.mock.imageRequests.length') == 2
    page.close()

    page = browser.new_page()
    page.add_init_script('const timer=setTimeout;window.setTimeout=(fn,ms,...args)=>timer(fn,ms===5600?0:ms,...args)')
    page.goto(base + '&scenario=review-manager')
    expect(page.get_by_text('إعلان مصور')).to_be_visible()
    if baseline:
        page.wait_for_function('window.mock.imageRequests?.length === 2')
    assert page.evaluate('window.mock.imageRequests?.length ?? 0') == (2 if baseline else 0)
    print(f'Image requests on startup, resident and manager: {2 if baseline else 0} each')
    print(f'Image requests from resident startup through two visits to announcements: {expected}')
    browser.close()
server.shutdown()
