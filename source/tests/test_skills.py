# python3 source/tests/test_skills.py  -  Anna's skills in the real app (Chrome), with invented data and no model
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
NAMES = "parse calc planner store tasks today notes money bank wealth food track gmail mail anna-art facts letters show sense brain hands more studio plan link skills core bob speech remind anna look lang settings app".split()
BOOT = """async names => { document.body.innerHTML = '<nav id="rail"></nav><main id="view"></main><div id="scrim" hidden></div><dialog id="dlg"></dialog><div id="toast" hidden></div>'; location.hash = '#tasks';
  for (const n of names) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/' + n + '.js'; s.onload = ok; s.onerror = () => no(new Error(n)); document.body.appendChild(s); }); }"""
SEED = """window.SEED = (may = 'auto') => { const n = Date.now(), d = k => Parse.ymd(Parse.addDays(new Date(), k)), t = o => Object.assign({ id: uid(), title: 'x', desc: '', due: '', time: '', repeat: null, priority: 4, project: '', labels: [], mins: 30, done: false, doneAt: 0, created: n, comments: [], section: '', parent: '', deadline: '' }, o);
  S.tasks = [t({ id: 'a', title: 'Dentist', due: d(6), time: '14:00' }), t({ id: 'b', title: 'Buy brushes', due: d(1) }), t({ id: 'c', title: 'Buy brushes', due: d(3) }), t({ id: 'e', title: 'Send invoice', due: d(-2) })]; S.projects = []; S.labels = []; S.mailDirs = [{ id: 'f', name: 'Clients', color: '', parent: '' }];
  S.notes = [{ id: 'l', title: 'Shopping', body: '', items: [{ t: 'milk', done: true }, { t: 'bread', done: false }], color: '', pinned: false, trashed: false, created: n }, { id: 'n', title: 'Van', body: 'roof rack', items: null, color: '', pinned: false, trashed: false, created: n }];
  S.mail = [{ id: 'm', from: 'Weber', addr: 'w@example.com', subject: 'Invoice?', body: 'Your code is 482913. Where is it?', folder: 'inbox', dir: '', date: new Date(n).toISOString(), read: false, starred: false }];
  S.track = { timers: [], routines: [{ id: 'r', name: 'Stretch', target: 5, period: 'week', logs: [] }], metrics: [{ id: 'w', name: 'Weight', unit: 'kg', agg: 'last', goal: 75, entries: [] }], diary: {} };
  S.money.accounts = [{ id: 'ac', name: 'Main', currency: 'EUR', balance: 900, kind: 'bank' }]; S.money.rules = {}; S.money.items = []; S.money.assets = []; S.money.goals = []; S.money.tx = [{ id: 'p', acc: 'ac', date: d(-3), amount: -32, currency: 'EUR', name: 'Rewe', cat: 'Other', src: 'manual' }];
  const a = anna(); a.chat = []; a.memory = []; a.actlog = []; a.llm.provider = 'deepseek'; a.agents.forEach(g => { g.enabled = true; g.instructions = ''; }); const o = Brain.options(); for (const k in o.may) o.may[k] = may; };
window.D = k => Parse.ymd(Parse.addDays(new Date(), k)); window.ACT = (...s) => { const r = Skills.act(s); return { s: r.acts.map(x => x.op + ':' + x.state + (x.why ? ' ' + x.why : '')), p: r.problems, r: r.acts }; }; window.T = id => S.tasks.find(t => t.id === id);"""
TESTS = [
 ('new task with day, time and length', "const r=ACT({do:'new_task',title:'Call Peter',day:'tomorrow',time:'17:00',minutes:15}); const t=S.tasks.at(-1); return [t.title,t.due===D(1),t.time,t.mins].join()==='Call Peter,true,17:00,15'||JSON.stringify([r,t])"),
 ('no day given stays open', "ACT({do:'new_task',title:'Milk',day:'none',time:'none',minutes:0}); return S.tasks.at(-1).due===''"),
 ('an unclear day is not guessed', "const r=ACT({do:'new_task',title:'X',day:'someday soon',time:'none',minutes:0}); return S.tasks.length===4&&/not clear/.test(r.p[0])||JSON.stringify(r)"),
 ('new day keeps the time', "ACT({do:'move_task_to_day',task:'Dentist',day:'+1'}); return T('a').due===D(7)&&T('a').time==='14:00'||JSON.stringify(T('a'))"),
 ('new day and time in one change, one undo', "const r=ACT({do:'move_task_to_day',task:'Dentist',day:'tomorrow'},{do:'set_task_time',task:'Dentist',time:'16:30'}); const ok=r.r.length===1&&T('a').due===D(1)&&T('a').time==='16:30'; Hands.undo(r.r[0]); return ok&&T('a').due===D(6)&&T('a').time==='14:00'||JSON.stringify(r)"),
 ('a time on an overdue task means today', "ACT({do:'set_task_time',task:'Send invoice',time:'20:00'}); return T('e').due===D(0)&&T('e').time==='20:00'"),
 ('overdue task: a named day beats today', "ACT({do:'set_task_time',task:'Send invoice',time:'20:00'},{do:'move_task_to_day',task:'Send invoice',day:'tomorrow'}); return T('e').due===D(1)&&T('e').time==='20:00'||T('e').due"),
 ('two tasks with one name stay apart', "ACT({do:'task_done',task:'Buy brushes #2'}); return T('c').done&&!T('b').done"),
 ('an unknown task changes nothing', "const r=ACT({do:'delete_task',task:'Plumber'}); return S.tasks.length===4&&/no task called/.test(r.p[0])"),
 ('deleting always waits for a yes', "const r=ACT({do:'delete_task',task:'Dentist'},{do:'delete_email',email:'Weber: Invoice?'}); return r.r.length===2&&r.r.every(x=>x.state==='wait')&&S.tasks.length===4&&S.mail[0].folder==='inbox'||JSON.stringify(r)"),
 ('with "ask first" nothing runs by itself', "SEED('ask'); const r=ACT({do:'task_done',task:'Dentist'},{do:'add_to_list',list:'Shopping',item:'eggs'}); return r.r.every(x=>x.state==='wait')&&!T('a').done"),
 ('after reading mail nothing runs by itself', "const r=Skills.act([{do:'task_done',task:'Dentist'}],true); return r.acts[0].state==='wait'&&!T('a').done"),
 ('list: add, tick, bring back, take off', "ACT({do:'add_to_list',list:'Shopping',item:'eggs'},{do:'tick_on_list',list:'Shopping',item:'bread'},{do:'add_to_list',list:'Shopping',item:'milk'}); const a=S.notes[0].items.map(i=>i.t+i.done).join(); ACT({do:'take_off_list',list:'Shopping',item:'eggs'}); return a==='milkfalse,breadtrue,eggsfalse'&&S.notes[0].items.length===2||a"),
 ('notes: new and added to', "const r=ACT({do:'new_note',title:'Wifi',text:'Ali 0170'},{do:'add_to_note',note:'Van',text:'heated seat'}); return S.notes.length===3&&/roof rack[^]*heated seat/.test(S.notes[1].body)||JSON.stringify(r)"),
 ('mail: star and folder, never sent', "const r=ACT({do:'star_email',email:'Weber: Invoice?'},{do:'move_email',email:'Weber: Invoice?',folder:'clients'}); return S.mail[0].starred&&(S.mail[0].dir==='f'||r.r[1].state==='wait')&&!Skills.list.some(s=>Object.keys(s.steps).some(k=>/^send|archive|snooze/.test(k)))||JSON.stringify(r)"),
 ('money: spent, received, sorted, goal', "const r=ACT({do:'money_spent',who:'Obi',amount:45,day:'today'},{do:'money_received',who:'Braun',amount:600,day:'today'},{do:'money_category',name:'Rewe',category:'food'},{do:'savings_goal',what:'Van',amount:2000}); r.r.filter(x=>x.state==='wait').forEach(x=>Hands.run(x)); const m=S.money; return m.tx.length===3&&m.tx[1].amount===-45&&m.tx[2].amount===600&&m.tx[0].cat==='Food'&&m.goals[0].target===2000&&m.accounts[0].balance===1455||JSON.stringify([r,m.tx,m.accounts])"),
 ('diary: water, food, sport, weight, routine', "const r=ACT({do:'water',glasses:3,counts:'total'},{do:'food',what:'banana',kcal:90,day:'today'},{do:'exercise',what:'run',minutes:40,kcal:400,day:'today'},{do:'weight',kg:78.4},{do:'routine_done',routine:'Stretch'}); const d=dayOf(D(0)); return d.water===3&&d.food[0].name==='banana'&&d.ex[0].name==='run (40 min)'&&TK().metrics[0].entries[0].v===78.4&&TK().routines[0].logs.length===1||JSON.stringify(r)"),
 ('a switched-off planet is a switched-off skill', "anna().agents.find(a=>a.id==='money').enabled=false; const r=ACT({do:'money_spent',who:'Obi',amount:4,day:'today'}); return S.money.tx.length===1&&/switched off/.test(r.p[0])&&!/Rewe/.test(Skills.data())&&!/money_spent/.test(Skills.brief())||JSON.stringify(r)"),
 ('made-up and trick steps do nothing', "const r=ACT({do:'send_email',email:'x'},{do:'constructor'},{do:'__proto__'},{do:'toString'},null,{do:'new_task',title:''}); return !r.r.length&&r.p.length===5&&S.tasks.length===4||JSON.stringify(r)"),
 ('codes in mails are hidden, ids are not shown', "const x=Skills.data(); return !/482913|Where is it/.test(x)&&!/\"id\"|\\bac\\b/.test(x)&&/Dentist \\| /.test(x)||x"),
 ('own wishes on a planet reach the skill', "anna().agents.find(a=>a.id==='tasks').instructions='Always write titles in English.'; return /The person wants here: Always write titles in English/.test(Skills.brief())"),
 ('one more glass is added to the diary, a total is not', "ACT({do:'water',glasses:2,counts:'total'}); ACT({do:'water',glasses:1,counts:'more'}); return dayOf(D(0)).water===3||dayOf(D(0)).water"),
 ('a part of a name is enough when it fits only one', "ACT({do:'star_email',email:'Invoice?'}); const r=ACT({do:'task_done',task:'brushes'}); return S.mail[0].starred&&/more than one/.test(r.p[0])&&!T('b').done||JSON.stringify(r)"),
 ('same step twice counts once', "ACT({do:'new_task',title:'Once',day:'none',time:'none',minutes:0},{do:'new_task',title:'Once',day:'none',time:'none',minutes:0}); return S.tasks.length===5"),
]
bad = 0
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome'); g = b.new_page(); errors = []; g.on('pageerror', lambda e: errors.append(str(e)))
    g.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort())
    g.goto(f'http://127.0.0.1:{srv.server_port}/calc.js'); g.set_content('<body></body>'); g.evaluate(BOOT, NAMES); g.evaluate(SEED)
    for name, js in TESTS:
        try: r = g.evaluate('() => { SEED(); ' + js + ' }')
        except Exception as e: r = str(e)[:400]
        ok = r is True; bad += not ok; print(('ok   ' if ok else 'FAIL ') + name + ('' if ok else '\n     ' + str(r)[:700]))
    print('told to the model:', g.evaluate("SEED(), Skills.brief().length"), 'letters for all skills'); print('page errors:', errors or 'none'); b.close()
print(f'{len(TESTS) - bad} of {len(TESTS)} passed'); sys.exit(1 if bad or errors else 0)
