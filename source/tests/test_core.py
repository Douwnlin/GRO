# python3 source/tests/test_core.py  -  the new Anna from message to finished change, in the real app (Chrome).
# Scaleway is played by this script with fixed answers, so this tests the app around the model, not the model.
import functools, http.server, json, os, sys, threading
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.argv = ['x']
src = open(os.path.join(HERE, 'test_skills.py'), encoding='utf8').read(); g0 = {'__file__': os.path.join(HERE, 'test_skills.py')}
exec(src.split('TESTS = [')[0], g0); NAMES, BOOT, SEED, port = g0['NAMES'], g0['BOOT'], g0['SEED'], g0['srv'].server_port
answers, seen = [], []
def reply(route):
    r = route.request
    if r.method == 'OPTIONS': return route.fulfill(status=204, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
    body = json.loads(r.post_data); seen.append({'url': r.url, 'auth': r.headers.get('authorization'), 'body': body, 'text': '\n'.join(m['content'] for m in body['messages'])})
    a = answers.pop(0) if answers else {'answer': 'nothing scripted', 'asks': True}
    if isinstance(a, int): return route.fulfill(status=a, headers={'access-control-allow-origin': '*'}, body='{}')
    route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'content-type': 'application/json'}, body=json.dumps({'choices': [{'message': {'content': a if isinstance(a, str) else json.dumps(a)}}], 'usage': {'prompt_tokens': 3000, 'completion_tokens': 200}}))
def A(*steps, **k): return dict({'organise': '', 'wishes': [], 'steps': list(steps), 'remember': '', 'asks': False, 'answer': ''}, **k)
PLAN = {'project': 'House move', 'first_day': '2027-01-04', 'last_day': 'none', 'day_starts_at': '09:00', 'hours_a_day': 6, 'weekends': 'no', 'question': '', 'tasks': [
  {'title': 'Pack the boxes', 'description': 'Pack everything and label it.', 'how_long': '8 h', 'hours': 8, 'people': 1, 'on_day': 'none', 'priority': 'high', 'estimate': False},
  {'title': 'Move the furniture', 'description': 'Drive everything over.', 'how_long': '5 h', 'hours': 5, 'people': 1, 'on_day': '2027-01-09', 'priority': 'high', 'estimate': False},
  {'title': 'Clean the old flat', 'description': 'Clean all rooms.', 'how_long': '3 h', 'hours': 3, 'people': 1, 'on_day': '2027-01-10', 'priority': 'low', 'estimate': True}]}
tests = []
def test(name):
    def d(f): tests.append((name, f)); return f
    return d
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome'); g = b.new_page(); errors = []; g.on('pageerror', lambda e: errors.append(str(e)))
    g.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort()); g.route('https://api.scaleway.ai/**', reply)
    g.goto(f'http://127.0.0.1:{port}/calc.js'); g.set_content('<body></body>'); g.evaluate(BOOT, NAMES); g.evaluate(SEED)
    def fresh(may='auto'):
        answers.clear(); seen.clear(); g.evaluate("may => { SEED(may); const a = anna(); a.llm.provider = 'scaleway'; a.llm.key = 'secret-key-1234567890'; a.llm.model = ''; AnnaUI.chat = true; location.hash = '#anna'; }", may); g.wait_for_timeout(60)
    def say(text, *a): answers.extend(a); g.evaluate('t => submitRequest(t)', text); g.wait_for_timeout(60); return g.evaluate("() => { const m = anna().chat.at(-1); return { role: m.role, text: m.text || '', why: m.why || '', note: m.note || '', error: !!m.error, cost: m.cost, acts: (m.acts || []).map(x => x.op + ':' + x.state), plans: (m.plans || []).map(p => p.state) }; }")
    js = g.evaluate

    @test('several things in one message, done and shown')
    def t():
        r = say('brushes are done, cost me 12 at obi, and eggs for the shop', A({'do': 'task_done', 'task': 'Buy brushes'}, {'do': 'money_spent', 'who': 'Obi', 'amount': 12, 'day': 'today'}, {'do': 'add_to_list', 'list': 'Shopping', 'item': 'eggs'}, answer='All done!'))
        page = g.inner_text('.chatlog'); return r['acts'] == ['task.done:done', 'payment.add:wait', 'note.item:done'] and 'All done' not in page and 'Allow' in page and 'DeepSeek through Scaleway' in page and r['cost'], r
    @test('the key goes to Scaleway only, never into a message; thinking is off')
    def t():
        say('hi', A(asks=True, answer='Hello!')); s = seen[0]; return s['url'] == 'https://api.scaleway.ai/v1/chat/completions' and s['auth'] == 'Bearer secret-key-1234567890' and 'secret-key' not in s['text'] and s['body']['reasoning_effort'] == 'none' and s['body']['model'] == 'deepseek-v4.1-flash-1214', s['url']
    @test('the talk before is sent along, with what really happened')
    def t():
        say('move the dentist to tomorrow', A({'do': 'move_task_to_day', 'task': 'Dentist', 'day': 'tomorrow'})); say('and at ten', A({'do': 'set_task_time', 'task': 'Dentist', 'time': '10:00'}))
        x = seen[1]['text']; return 'They: move the dentist to tomorrow' in x and 'Change task' in x and '(done)' in x and js("T('a').due === D(1) && T('a').time === '10:00'"), x[-700:]
    @test('taking back one of two things')
    def t():
        say('call mum, and add flour', A({'do': 'new_task', 'title': 'Call mum', 'day': 'none', 'time': 'none', 'minutes': 0}, {'do': 'add_to_list', 'list': 'Shopping', 'item': 'flour'}))
        r = say('no, not the flour', A({'do': 'take_back', 'what': 'flour'}), {'numbers': [2]}); return js("S.tasks.some(t => t.title === 'Call mum') && !S.notes[0].items.some(i => i.t === 'flour')") and 'flour' in r['text'], r
    @test('an email is opened only when needed; after it everything waits for a yes')
    def t():
        r = say('what does weber want? and do it', A({'do': 'read_email', 'email': 'Weber: Invoice?'}, asks=True), A({'do': 'task_done', 'task': 'Send invoice'}, asks=True, answer='He asks where the invoice is.'))
        return 'Where is it' not in seen[0]['text'] and 'Where is it' in seen[1]['text'] and '482913' not in seen[1]['text'] and r['acts'] == ['task.done:wait'] and 'invoice' in r['text'], r
    @test('web search, then an answer from it')
    def t():
        js("window.fetchReal = fetch; window.fetch = (u, o) => String(u).includes('web_search') ? Promise.resolve(new Response(JSON.stringify({ results: [{ title: 'Shop', url: 'https://x.test', content: 'open until 13:00' }] }))) : fetchReal(u, o); 0")
        r = say('is the shop open on new years eve', A({'do': 'search_web', 'query': 'shop opening hours 31 December'}, asks=True), A(asks=True, answer='Yes, until 13:00.')); js("window.fetch = fetchReal; 0"); return r['text'] == 'Yes, until 13:00.' and 'open until 13:00' in seen[1]['text'], r
    @test('a plan: draft first, right start, what follows the move comes after it')
    def t():
        r = say('plan my move', A(organise='move house on the 9th'), PLAN); n = js('S.tasks.length'); js("Plan.create(anna().chat.at(-1).plans[0]); 0")
        x = js("S.tasks.filter(t => t.project === 'House move').map(t => [t.title, t.due, t.time, t.mins, t.priority, !!t.desc])")
        return r['plans'] == ['wait'] and n == 4 and x == [['Pack the boxes (1/2)', '2027-01-04', '09:00', 360, 1, True], ['Pack the boxes (2/2)', '2027-01-05', '09:00', 120, 1, True], ['Move the furniture', '2027-01-09', '09:00', 300, 1, True], ['Clean the old flat', '2027-01-10', '09:00', 180, 4, True]], [r, x]
    @test('a job from an email: one plan with its project, never the same tasks twice, no false words')
    def t():
        job = [{'do': 'new_project', 'name': 'Move'}, {'do': 'new_task', 'title': 'Pack all boxes', 'day': '2027-01-04', 'time': '08:00', 'minutes': 60}, {'do': 'new_task', 'title': 'Call mum', 'day': 'tomorrow', 'time': '17:00', 'minutes': 0}, {'do': 'put_in_project', 'task': 'Pack all boxes', 'project': 'Move'}]
        r = say('read the weber mail, plan it, make a project with tasks and times, and remind me to call mum tomorrow at five', A({'do': 'read_email', 'email': 'Weber: Invoice?'}, organise='the job from the mail'), A(*job, organise='move house', asks=True, answer='The tasks are in the calendar, but I cannot create a project.'), PLAN)
        n = len(seen); js("Plan.create(anna().chat.at(-1).plans[0]); 0")
        return n == 3 and r['acts'] == ['task.add:wait'] and r['plans'] == ['wait'] and r['text'] == '' and r['why'] == '' and js("S.projects.some(p => p.name === 'House move') && S.tasks.filter(t => t.project === 'House move').length === 4"), [r, n]
    @test('changing the plan replaces the draft')
    def t():
        say('plan my move', A(organise='move'), PLAN); r = say('eight hours a day', A({'do': 'change_plan', 'change': '8 hours a day'}), dict(PLAN, hours_a_day=8)); return js("anna().chat.flatMap(m => m.plans || []).map(p => p.state + p.hoursPerDay).join()") == 'skip6,wait8' and 'House move' in seen[2]['text'], r
    @test('out of credit: only "No credits"')
    def t(): r = say('hi', 402); return r['error'] and r['text'] == 'No credits' and len(seen) == 1, r
    @test('a refused key and an unusable answer are explained, nothing changes')
    def t(): a = say('hi', 401); c = say('delete all', 'sure, deleted!'); return 'key' in a['text'] and c['error'] and js('S.tasks.length') == 4, [a, c]
    @test('"I did it" without doing anything is never left standing')
    def t(): d0 = A(answer='Done, I ticked it off!', wishes=['Finish the dentist']); r = say('finish the dentist', d0, d0); c = say('finish it', A(answer='Done!')); d = say('thanks', A(asks=True, answer='Any time!')); return js("!T('a').done") and r['text'] == '' and 'Nothing was changed' in r['note'] and 'Nothing was changed' in c['note'] and d['note'] == '', [r, c, d]
    @test('a step that did not fit is put right once, and nothing is done twice')
    def t():
        r = say('brushes are done and add eggs', A({'do': 'task_done', 'task': 'Buy brush'}, {'do': 'add_to_list', 'list': 'Shopping', 'item': 'eggs'}, wishes=['x']), A({'do': 'task_done', 'task': 'Buy brushes'}, {'do': 'add_to_list', 'list': 'Shopping', 'item': 'eggs'})); return len(seen) == 2 and js("S.tasks.filter(t => t.done).length") == 1 and len(r['acts']) == 2 and r['why'] == '' and 'more than one' in seen[1]['text'], [r, len(seen)]
    @test('a second failure is said plainly, with no third try')
    def t(): r = say('finish the roof', A({'do': 'task_done', 'task': 'Roof'}), A({'do': 'task_done', 'task': 'Roof'})); return len(seen) == 2 and 'no task called' in r['why'] and not r['acts'], [r, len(seen)]
    @test('lasting facts are remembered and used')
    def t(): say('i never work on fridays', A(remember='They never work on Fridays.')); say('hm', A(asks=True, answer='Yes?')); return js("anna().memory[0].text") == 'They never work on Fridays.' and 'never work on Fridays' in seen[1]['text'].split('What you know about them')[-1], js('anna().memory')
    @test('account numbers and addresses are covered, and right again in GRO')
    def t():
        say('note: pay DE89 3704 0044 0532 0130 00, mail jan@example.com', A({'do': 'new_note', 'title': 'Pay', 'text': '[account 1], [address 1]'})); s = seen[0]['text']
        return '0532' not in s and 'jan@' not in s and js("S.notes.at(-1).body") == 'DE89 3704 0044 0532 0130 00, jan@example.com', js("S.notes.at(-1)")
    @test('"ask first" keeps every change waiting')
    def t(): fresh('ask'); r = say('dentist is done', A({'do': 'task_done', 'task': 'Dentist'})); return r['acts'] == ['task.done:wait'], r
    @test('switching the provider keeps the model names and brings the earlier Anna back')
    def t(): return js("Core.on()") and js("(anna().llm.provider = 'local', !Core.on())"), ''
    @test('the Tracking planet joins agents that were saved before')
    def t(): return js("(() => { const a = anna(); a.agents = a.agents.filter(x => x.id !== 'track'); a.metTrack = false; anna(); return a.agents.map(x => x.id).join(); })()") == 'tasks,calendar,mail,notes,money,track,mediator,bob', js("anna().agents.map(x => x.id)")
    bad = 0
    for name, f in tests:
        fresh()
        try: ok, info = f()
        except Exception as e: ok, info = False, repr(e)[:500]
        bad += not ok; print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else '\n     ' + str(info)[:900]))
    fresh(); say('hi', A(asks=True, answer='Hello')); print('letters sent for "hi":', len(seen[0]['text'])); print('page errors:', errors or 'none'); b.close()
print(f'{len(tests) - bad} of {len(tests)} passed'); os._exit(1 if bad or errors else 0)
