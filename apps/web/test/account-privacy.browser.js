// Run with scripts/ui/run-browser-check.mjs and a local static web build.
// Only fixtures are used. No account, database, room or game is created.
async (page, artifacts) => {
  const out = await artifacts.directory('web');
  const url = page.url() === 'about:blank' ? 'http://127.0.0.1:5173/' : page.url();
  const check = (condition, message) => { if (!condition) throw Error(message); };
  check(['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname), 'Local fixture page required');
  const score = {completed:2, wins:1, losses:1, aborted:0, winRate:0.5};
  const stats = {...score, byTeam:{blue:score, red:score}, byRole:Object.fromEntries(
    ['merlin','percival','guinevere','loyal','morgana','assassin','mordred','oberon','minion'].map(r=>[r,score]))};
  const user = {id:'00000000-0000-4000-8000-000000000001', nickname:'悟空Night七十二般变化', playerCode:'123456', avatar:'leaf', hasPassphrase:true};
  const actions = {
    profile: ['删除个人资料', '删除资料', '历史对局改用默认昵称', '个人资料已删除'],
    messages: ['删除已发消息', '删除消息', '保留其他玩家发送的消息', '已删除你发出的私信'],
    account: ['注销账号', '注销账号', '按局匿名保留', '账号已注销'],
  };
  const errors = [], results = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error' && !msg.text().includes('Failed to load resource')) errors.push(msg.text()); });
  page.on('requestfailed', req => { if (['image','font','script','stylesheet'].includes(req.resourceType())) errors.push(req.url()); });
  const password = ' Example7! ';
  const calls = [];
  let failure, signedIn;
  await page.route('**/api/**', async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    if (path.endsWith('/me')) return route.fulfill(signedIn ? {json:{user,roomId:null}} : {status:401,json:{error:'UNAUTHENTICATED'}});
    if (path.endsWith('/me/stats')) return route.fulfill({json:stats});
    if (path.endsWith('/me/privacy')) {
      const data = req.postDataJSON();
      calls.push({action:data.action, confirm:data.confirm, method:req.method(),
        verified:data.passphrase===password && data.expectedUserId===user.id && req.headers()['x-avalon-user']===user.id});
      if (failure) return route.fulfill({status:400,json:{error:failure}});
      signedIn = false;
      return route.fulfill({json:{ok:true}});
    }
    if (req.method() !== 'GET') errors.push('Unexpected write ' + path);
    return route.fulfill({json:{friends:[], rooms:[], messages:[], announcement:{enabled:false}, freeAccessMode:true}});
  });
  const button = name => page.getByRole('button',{name,exact:true});
  const dialog = page.getByRole('dialog');
  const input = page.getByLabel('当前账号口令');
  for (const [width,height,action] of [[320,568,'account'],[393,650,'messages'],[393,844,'profile'],[430,932,'setup'],[1280,800,'account'],[1440,900,'profile']]) {
    user.hasPassphrase = action !== 'setup';
    signedIn = true;
    const images = [];
    await page.setViewportSize({width,height});
    await page.goto(url);
    await button('个人中心').click();
    await page.locator('.stat-grid strong').first().waitFor();
    const capture = async (state, selector='.privacy-sheet') => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].filter(i => i.complete || i.loading !== 'lazy').map(i => i.decode()));
      });
      const issues = await page.locator(selector).evaluate(root => {
        const bounds = root.getBoundingClientRect();
        const issues = [];
        for (const el of [root,...root.querySelectorAll('button, input, p, label, .flow-scroll-body')]) {
          const r = el.getBoundingClientRect();
          if (!r.width || r.top < 0 || r.bottom > innerHeight || r.left < bounds.left-1 || r.right > bounds.right+1 ||
              r.left < 0 || r.right > innerWidth || el.scrollWidth > el.clientWidth+1 || el.scrollHeight > el.clientHeight+1) {
            issues.push(el.className || el.tagName);
          }
        }
        return issues;
      });
      check(!issues.length, width+'x'+height+' '+state+' clipped '+issues);
      const file = width+'x'+height+'-'+state+'.png';
      await page.screenshot({path:out+'/'+file});
      images.push(file);
    };
    await capture('entry','.account-quick-tools');
    const before = calls.length;
    await button('隐私与注销').click();
    await capture('choices');
    await button('删除已发消息').click();
    if (user.hasPassphrase) await input.fill(password);
    await button('取消').click();
    await button('关闭').click();
    await button('隐私与注销').click();
    const [title,confirm,effect,success] = actions[action] || actions.account;
    await button(title).click();
    const copy = await dialog.innerText();
    for (const text of [user.playerCode,user.nickname,effect,'不可撤销','所有设备']) check(copy.includes(text),'Missing '+text);
    if (action!=='profile') check(copy.includes('无法撤回他人设备已收到的内容'),'Room messages are relayed only');
    await capture(action);
    check(calls.length===before,'Selection or cancellation submitted a request');
    if (action==='setup') {
      check(await input.count()===0 && await button('确认注销账号').count()===0,'Unverified account can submit');
      await button('去设置口令').click();
      await page.locator('.account-recovery[open] #account-new-passphrase').waitFor();
      check(calls.length===before,'Password setup sent a privacy request');
    } else {
      const submit = button('确认'+confirm);
      check(await submit.isDisabled() && await input.getAttribute('type')==='password','Unmasked or missing verification');
      await page.evaluate(id => {
        const known = JSON.parse(localStorage.getItem('avalon_known_accounts'));
        localStorage.setItem('avalon_known_accounts',JSON.stringify([...known.filter(a=>a.id===id),
          {id:'other',nickname:'同机玩家',playerCode:'654321',lastSeen:1}]));
        localStorage.setItem('avalon_account_recovery_keys',JSON.stringify({[id]:'x'.repeat(30),other:'y'.repeat(30)}));
        for(const type of ['heart-bell','guanyin']) for (const owner of [id,'other']) localStorage.setItem('avalon:'+type+'-read:game:'+owner,'read');
      },user.id);
      if (width===320) {
        for (const [code,text] of [['PRIVACY_VERIFICATION_REQUIRED','设置账号口令'],['INVALID_CREDENTIALS','口令不正确'],
          ['USER_IN_ACTIVE_ROOM','退出房间'],['PASSPHRASE_CHANGE_REQUIRED','临时口令'],['MANAGES_DEDICATED_ROOMS','转移专属房管理权']]) {
          failure = code;
          await input.fill(password);
          await submit.click();
          await dialog.getByRole('alert').filter({hasText:text}).waitFor();
          check(await submit.isDisabled() && !await input.inputValue(),'Failed verification kept a password');
          check(await page.evaluate(id=>Boolean(localStorage.getItem('avalon:guanyin-read:game:'+id)),user.id),'Error erased local data');
        }
        await capture('error');
      }
      failure = null;
      await input.fill(password);
      await submit.click();
      await button('登录或注册').waitFor();
      await page.getByRole('status').filter({hasText:success}).waitFor();
      const sent = calls.slice(before);
      check(sent.length===(width===320?6:1) && sent.every(c=>c.method==='POST' && c.action===action && c.confirm===confirm && c.verified),'Wrong request');
      check(await page.evaluate(({secret,id}) => {
        const accounts = JSON.parse(localStorage.getItem('avalon_known_accounts'));
        const credentials = JSON.parse(localStorage.getItem('avalon_account_recovery_keys'));
        return accounts.length===1 && accounts[0].id==='other' && !accounts[0].recoveryCode && !credentials[id] &&
          credentials.other==='y'.repeat(30) && !JSON.stringify([localStorage, sessionStorage]).includes(secret) &&
          ['heart-bell','guanyin'].every(t=>!localStorage.getItem('avalon:'+t+'-read:game:'+id) && localStorage.getItem('avalon:'+t+'-read:game:other')==='read') &&
          Boolean(localStorage.getItem('avalon_session_change'));
      },{secret:password,id:user.id}),'Local account data was not cleared selectively');
    }
    results.push({width,height,action,images});
  }
  check(!errors.length,JSON.stringify(errors));
  return {results,errors};
}
