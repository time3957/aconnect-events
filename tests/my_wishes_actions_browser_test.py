"""My Wishes availability checks with local API fixtures, without database writes."""
import tempfile
import threading
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

from creator_responsive_browser_test import Handler, hidden


class WishesHandler(Handler):
    releases = []
    fail_festival = False

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/festival':
            if self.fail_festival:
                return self.reply({'ok': False, 'error': 'Fixture unavailable'}, 503)
            return self.reply({'ok': True, 'festival': {'id': 'fixture', 'title': 'Fixture', 'status': 'OPEN', 'settings': {}},
                               'accessGranted': True, 'stats': {}, 'guestSession': {
                                   'canReleaseKrathong': not any(r['type'] == 'KRATHONG' for r in self.releases),
                                   'canReleaseLantern': not any(r['type'] == 'LANTERN' for r in self.releases),
                               }})
        if path == '/api/me/releases':
            return self.reply({'ok': True, 'releases': self.releases})
        return super().do_GET()

    def do_DELETE(self):
        release_id = urlparse(self.path).path.rsplit('/', 1)[-1]
        type(self).releases = [r for r in self.releases if r['id'] != release_id]
        self.reply({'ok': True})


def main():
    server = ThreadingHTTPServer(('127.0.0.1', 0), WishesHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory(prefix='lk-wishes-actions-') as temporary:
        options = Options()
        options.add_argument('--headless=new')
        options.add_argument('--no-sandbox')
        options.add_argument('--disable-dev-shm-usage')
        options.add_argument('--window-size=1440,900')
        options.add_argument(f'--user-data-dir={temporary}/profile')
        driver = webdriver.Chrome(options=options)
        try:
            driver.get(f'http://127.0.0.1:{server.server_port}/')
            wait = WebDriverWait(driver, 15)

            def open_wishes():
                driver.find_element(By.ID, 'btn-nav-brand').click()
                driver.find_element(By.ID, 'btn-nav-more').click()
                driver.find_element(By.ID, 'btn-nav-my-wishes').click()
                wait.until(lambda d: not hidden(d, 'view-my-wishes'))

            def expect_buttons(krathong, lantern):
                wait.until(lambda d: (not hidden(d, 'btn-mywishes-new-krathong'),
                                      not hidden(d, 'btn-mywishes-new-lantern')) == (krathong, lantern))

            for types in [[], ['KRATHONG'], ['LANTERN'], ['KRATHONG', 'LANTERN']]:
                WishesHandler.releases = [dict(id=kind, type=kind, nickname=kind, templateId='k-one',
                                              visibility='PUBLIC', wishText='Fixture wish', createdAt='2026-11-10T00:00:00Z')
                                          for kind in types]
                open_wishes()
                wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, '#my-wishes-grid > div')) == len(types))
                expect_buttons('KRATHONG' not in types, 'LANTERN' not in types)
                if types == ['KRATHONG']:
                    driver.save_screenshot('/tmp/loykrathong-my-wishes-only-lantern.png')
                print(f'PASS released={types}: only available actions shown')

            driver.find_elements(By.CSS_SELECTOR, '#my-wishes-grid [data-action="delete"]')[0].click()
            wait.until(lambda d: len(d.find_elements(By.CSS_SELECTOR, '#my-wishes-grid > div')) == 1)
            expect_buttons(True, False)
            print('PASS deleting Krathong restores only the Krathong action')

            WishesHandler.fail_festival = True
            open_wishes()
            wait.until(lambda d: 'Fixture unavailable' in d.find_element(By.ID, 'toast-container').text)
            expect_buttons(False, False)
            print('PASS failed availability refresh hides stale actions')
        finally:
            driver.quit()
            server.shutdown()
            server.server_close()


if __name__ == '__main__':
    main()
