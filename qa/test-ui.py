"""Local Chromium QA. Recorded public candles are test-only, never shipped as app data."""
import json,sys,threading,os
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from playwright.sync_api import sync_playwright
from datetime import datetime,timezone
base=Path(__file__).resolve().parents[1]
rows=json.load(open(sys.argv[1]))
anchor=int(rows[-1][0])+300000
clock=anchor+15000
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(base)))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
    ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,locale='ru-RU',service_workers='block')
    ctx.add_init_script("localStorage.setItem('cc36-prefs', JSON.stringify({source:'global'}))")
    page=ctx.new_page()
    page.clock.install(time=datetime.fromtimestamp(clock/1000,timezone.utc))
    errors=[];paths=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    def route(r):
        from urllib.parse import urlparse,parse_qs
        u=urlparse(r.request.url); q=parse_qs(u.query); paths.append(u.path)
        if 'api.bybit.com'==u.netloc:
            r.fulfill(status=403,body='Blocked in test');return
        symbol=q.get('symbol',['BTCUSDT'])[0]
        if u.path.endswith('/time'):result={'timeSecond':str(clock//1000)}
        elif u.path.endswith('/kline'):
            end=int(q['end'][0]); n=int(q['limit'][0]);result={'symbol':symbol,'list':[list(map(str,x)) for x in rows if x[0]<=end][-n:][::-1]}
        elif u.path.endswith('/tickers'):result={'list':[{'symbol':s,'lastPrice':str(rows[-1][4]),'price24hPcnt':'0.02','turnover24h':'420000','bid1Price':'100','ask1Price':'100.1'} for s in ['BTCUSDT','ETHUSDT','SOLUSDT']]}
        elif u.path.endswith('/orderbook'):result={'s':symbol,'b':[['100','20']],'a':[['100.1','10']],'ts':clock}
        else: raise Exception(u.path)
        r.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*'},json={'retCode':0,'result':result,'time':clock})
    page.route('https://api.bybit.com/**',route);page.route('https://api.bybit.eu/**',route)
    page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
    page.locator('#status').filter(has_text='403').wait_for(timeout=10000)
    assert page.locator('#price').inner_text()=='—'
    page.locator('#source').select_option('eu')
    page.locator('#progress').filter(has_text='Проверено').wait_for(timeout=50000)
    assert page.locator('#price').inner_text()!='—'
    assert any(x in page.locator('#forecastResult').inner_text() for x in ('Историческая частота','Оценка сценариев модели'))
    assert 'RSI' in page.locator('#mtfRows').inner_text() and 'Спред' in page.locator('#depth').inner_text()
    for h in [30,60,240,15]:
        page.locator(f'[data-h="{h}"]').click()
        assert page.locator(f'[data-h="{h}"]').get_attribute('aria-pressed')=='true'
    assert page.locator('.mtf-row').count()==5
    assert '5 / 5' in page.locator('#mtfSummary').inner_text()
    for f in [3,12,48,288,1]: page.locator(f'[data-frame="{f}"]').click()
    page.locator('[data-mtf="288"]').click()
    assert page.locator('[data-frame="288"]').get_attribute('aria-pressed')=='true'
    assert page.locator('canvas').get_attribute('width') is not None
    page.screenshot(path=str(base.parent/'v38-ui-mobile.png'),full_page=True)
    page.locator('nav [data-nav=market]').click()
    page.locator('#search').fill('ETH')
    assert page.locator('.marketrow').count()==1
    page.locator('nav [data-nav=validation]').click()
    assert page.locator('.valrow').count()==4
    assert page.locator('.compare').count()==4
    page.locator('nav [data-nav=lab]').click()
    assert '1\xa0000' in page.locator('#labEquity').inner_text() or '1 000' in page.locator('#labEquity').inner_text()
    page.locator('#labBuy').click()
    page.locator('#labStatus').filter(has_text='Виртуальная покупка').wait_for(timeout=15000)
    assert 'BTC/USDT' in page.locator('#labPosition').inner_text()
    assert 'Покупка' in page.locator('#labLog').inner_text()
    assert page.locator('#labBuy').is_disabled()
    page.locator('#labSell').click()
    page.locator('#labStatus').filter(has_text='Виртуальная продажа').wait_for(timeout=15000)
    assert 'Продажа' in page.locator('#labLog').inner_text()
    assert 'Нет открытой позиции' in page.locator('#labPosition').inner_text()
    page.locator('#labStart').click()
    assert 'Входы включены' in page.locator('#labRunState').inner_text()
    page.locator('#labStop').click()
    assert 'паузе' in page.locator('#labRunState').inner_text()
    page.locator('#labEventTitle').fill('Fixture event')
    page.locator('#labEventUrl').fill('https://example.org/news-fixture')
    page.locator('#labAddEvent').click()
    assert 'Fixture event' in page.locator('#labEvents').inner_text()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=str(base.parent/'v38-lab-mobile.png'),full_page=True)
    # Persistence after new page load with the same storage.
    page.reload(wait_until='domcontentloaded')
    page.locator('nav [data-nav=lab]').click()
    assert 'Продажа' in page.locator('#labLog').inner_text()
    assert 'Fixture event' in page.locator('#labEvents').inner_text()
    page.locator('nav [data-nav=settings]').click()
    assert page.get_by_text('Удалить сохранённые ключи',exact=True).is_visible()
    assert page.locator('input[type=password]').count()==0
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors,errors
    assert all(x in ['/v5/market/time','/v5/market/tickers','/v5/market/kline','/v5/market/orderbook'] for x in paths)
    print('PASS mobile Chromium: forecasts, chart, market, paper buy and sell, A/B start/pause, news annotation, reload persistence, no overflow or private API calls.')
    browser.close()
server.shutdown()
