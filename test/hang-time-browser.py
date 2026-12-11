"""Smoke-test `npm run build` output served by `npm run preview`."""
import os
from playwright.sync_api import sync_playwright, expect

base = os.environ.get('TEST_URL', 'http://127.0.0.1:4321')
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 1440, 'height': 900})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda response: errors.append(response.url) if response.status >= 400 and response.url.startswith(base) else None)
    page.add_init_script('''window.audioCalls = 0; window.toneCalls = 0;
      const Audio = window.AudioContext;
      window.AudioContext = class extends Audio {
        constructor() { super(); window.audioCalls++; }
        createOscillator() { window.toneCalls++; return super.createOscillator(); }
      };''')
    page.goto(base)
    expect(page.get_by_role('button', name='Enter with sound')).to_be_visible()
    expect(page.locator('[data-counter]')).to_have_text('100')
    assert page.evaluate('window.audioCalls') == 0
    page.get_by_role('button', name='Enter with sound').click()
    expect(page.locator('[data-loader]')).to_be_hidden()
    expect(page.locator('[data-curtain]')).to_be_hidden()
    expect(page.get_by_role('button', name='Sound effects')).to_have_attribute('aria-pressed', 'true')
    assert page.evaluate('window.audioCalls') == 1 and page.evaluate('window.toneCalls') > 0
    tiles = page.locator('[data-tile]')
    expect(tiles).to_have_count(12)
    assert tiles.first.bounding_box()['width'] > 410
    page.mouse.move(110, 100)
    expect(page.locator('.is-hover')).to_have_count(1)
    expect(page.locator('[data-cursor]')).to_be_visible()
    expect(page.locator('.is-hover .hang-caption')).to_be_visible()
    start = tiles.first.get_attribute('style')
    page.mouse.down()
    page.mouse.move(40, 100, steps=8)
    page.mouse.up()
    assert page.url.rstrip('/') == base
    expect(tiles.first).not_to_have_attribute('style', start)
    page.locator('[data-strip]').focus()
    page.keyboard.press('ArrowRight')
    page.evaluate('window.slider.prev()')
    page.get_by_role('button', name='Sound effects').click()
    assert page.evaluate("localStorage.getItem('hang-time-sound')") == 'off'
    page.goto(base + '/?embed')
    expect(page.locator('[data-loader]')).to_be_hidden()
    expect(page.get_by_role('button', name='Sound effects')).to_have_attribute('aria-pressed', 'false')
    page.goto(base + '/blog/')
    assert page.locator('.timeline-entry[data-source="instagram"]').count() >= 12
    assert page.locator('.timeline-entry[data-source="wordpress"]').count() >= 8
    page.get_by_label('Source').select_option('wordpress')
    expect(page.locator('.timeline-entry[data-source="instagram"]:visible')).to_have_count(0)
    page.get_by_label('Year').select_option('2019')
    expect(page.locator('.timeline-year:visible')).to_have_attribute('data-year', '2019')
    page.get_by_role('link', name='DanceOut 2019', exact=False).click()
    expect(page.get_by_role('heading', name='DanceOut 2019')).to_be_visible()
    page.goto(base + '/gallery/')
    expect(page.get_by_role('heading', name='Films')).to_be_visible()
    assert page.locator('video[controls]').count() >= 3
    assert not errors, errors

    phone = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, reduced_motion='reduce')
    phone.goto(base + '/?embed')
    tile = phone.locator('[data-tile]').first
    expect(phone.locator('.hang-ready')).to_be_visible()
    phone.wait_for_function("document.querySelector('[data-tile]').style.getPropertyValue('--x') !== ''")
    assert abs(tile.bounding_box()['width'] - 241.8) < 1
    position = tile.get_attribute('style')
    phone.wait_for_timeout(250)
    expect(tile).to_have_attribute('style', position)
    phone.evaluate('window.slider.next()')
    expect(tile).not_to_have_attribute('style', position)
    assert phone.evaluate('document.documentElement.scrollWidth === innerWidth')
    browser.close()
print('Hang Time desktop, embed, timeline, gallery, and reduced-motion phone checks passed.')
