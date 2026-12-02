import functools
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright, expect

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

folder = sys.argv[1] if len(sys.argv) > 1 else '/tmp/elomara-dialog-fixture'
server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=folder))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = 'http://127.0.0.1:' + str(server.server_port)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(headless=True, args=['--no-sandbox'])
    for count in [14, 365]:
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.goto(f'{url}/?count={count}', wait_until='load')
        card = page.locator('article.apartment-compact-card')
        expect(card.first).to_be_visible(timeout=20000)
        expect(page.locator('[data-tour="collections-search"]')).to_be_visible()
        if count == 365:
            expect(page.get_by_text('سجل الفيلات والتحصيل والمدفوعات')).to_be_visible()
            expect(card).to_have_count(50)
            expect(page.get_by_text('صفحة 1 من 8')).to_be_visible()
            page.get_by_role('button', name='التالي', exact=True).click()
            expect(page.get_by_text('صفحة 2 من 8')).to_be_visible()
            expect(card).to_have_count(50)
            page.get_by_role('button', name='السابق', exact=True).click()
            expect(page.get_by_text('صفحة 1 من 8')).to_be_visible()
            page.locator('[data-tour="collections-search"]').fill('365')
            expect(card).to_have_count(1)
            expect(card.first.get_by_text('فيلا 365', exact=False)).to_be_visible()
            expect(page.get_by_text('صفحة 1 من 8')).to_have_count(0)
            page.locator('[data-tour="collections-search"]').fill('')
            expect(card).to_have_count(50)
        else:
            expect(page.get_by_text('سجل الشقق والتحصيل والمدفوعات')).to_be_visible()
            expect(card).to_have_count(14)
            expect(page.get_by_text('صفحة 1 من 8')).to_have_count(0)
        assert not errors, f'JavaScript errors with {count} units: {errors[:3]}'
        print(f'PASS collections mobile layout: {count} units; page/search controls')
        page.close()
    browser.close()
server.shutdown()
