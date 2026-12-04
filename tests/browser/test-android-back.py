"""Exercise the app's Android Back listener through the mocked Capacitor bridge."""
import functools
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def assert_screen(page, name):
    expect(page.locator('main')).to_have_attribute('data-tour-page', name, timeout=12000)


def assert_stayed_in_app(page):
    assert page.evaluate('window.nativeMinimizations') == 0


def back(page):
    page.evaluate('window.nativeBack()')


handler = functools.partial(QuietHandler, directory='/tmp/elomara-membership-ui')
with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}'
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
        for scenario, home in [('review-manager', 'dashboard'), ('tour-resident', 'home')]:
            page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
            page.goto(f'{url}/?scenario={scenario}&androidBack')
            assert_screen(page, home)
            session = page.evaluate('window.authState.id')
            assert session
            assert page.evaluate('window.authState.admin') == (home == 'dashboard')

            if home == 'dashboard':
                page.get_by_role('button', name='الشقق والتحصيل', exact=True).click()
                page.locator('[data-tour="collections-pay"]').click()
                payment = page.locator('[aria-labelledby="payment-modal-title"]')
                expect(payment).to_be_visible()
                back(page)
                expect(payment).to_have_count(0)
                assert_screen(page, 'collections')
                assert_stayed_in_app(page)
                back(page)
                assert_screen(page, home)

            more = page.get_by_role('button', name='المزيد', exact=True)
            more.click()
            assert_screen(page, 'more')
            if home == 'dashboard':
                page.get_by_role('button', name='الاشتراك والباقات', exact=True).click()
                expect(page.get_by_role('heading', name='الاشتراك والباقات')).to_be_visible()
                back(page)
                expect(page.get_by_role('heading', name='المزيد', exact=True)).to_be_visible()
            page.get_by_role('button', name='إعدادات التطبيق والحساب', exact=True).click()
            page.get_by_role('button', name='المظهر', exact=False).click()
            look = page.get_by_role('heading', name='المظهر', exact=True)
            expect(look).to_be_visible()
            back(page)
            expect(page.get_by_role('heading', name='إعدادات التطبيق')).to_be_visible()
            back(page)
            assert_screen(page, 'more')
            back(page)
            assert_screen(page, home)

            # Return home using the bottom bar, leaving a previous page in history.
            more.click()
            page.get_by_role('button', name='الرئيسية', exact=True).click()
            assert_screen(page, home)
            bell = page.get_by_role('button', name='الإشعارات', exact=False).first
            bell.click()
            panel = page.locator('[data-notification-dialog]')
            expect(panel).to_be_visible()
            history_length = page.evaluate('history.length')
            back(page)
            expect(panel).to_have_count(0)
            expect(bell).to_be_focused()
            assert_screen(page, home)
            assert_stayed_in_app(page)

            back(page)
            assert page.evaluate('window.nativeMinimizations') == 1
            assert page.evaluate('history.length') == history_length
            assert_screen(page, home)
            assert page.evaluate('window.authState.id') == session
            page.evaluate('window.nativeResume()')
            assert_screen(page, home)
            assert page.evaluate('window.authState.id') == session
            page.close()
            print(f'PASS {scenario}: layers, page history, home exit, and signed-in resume')
        browser.close()
    server.shutdown()
