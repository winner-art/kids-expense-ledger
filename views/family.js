/** 页面：我的家庭（创建 / 邀请码 / 成员 / 退出） */
const { esc } = require("../lib/util");

function familyPage(family, members, user) {
  if (!family) {
    return `
<div class="page-head"><h1>我的家庭</h1></div>
<div class="flashes"><div class="flash warn">你还没有加入家庭。创建一个家庭并把邀请码发给家人，或者输入家人给你的邀请码加入。</div></div>
<div class="grid-2">
  <form method="post" action="/family/create" class="panel form">
    <h2>创建家庭</h2>
    <label>家庭名称<input name="name" required maxlength="20" placeholder="例如：妞妞家"></label>
    <div class="row-actions"><button class="btn primary" type="submit">创建并加入</button></div>
  </form>
  <form method="post" action="/family/join" class="panel form">
    <h2>加入家庭</h2>
    <label>邀请码<input name="code" required maxlength="12" placeholder="8 位邀请码" autocapitalize="characters" autocomplete="off"></label>
    <div class="row-actions"><button class="btn primary" type="submit">加入</button></div>
  </form>
</div>`;
  }

  const memberRows = members
    .map(
      (member) => `<li class="split-item">
      <span class="split-dot" style="background:var(--brand)"></span>
      <span class="split-name">${esc(member.display_name)}${member.id === user.id ? '<span class="muted small">（我）</span>' : ""}</span>
      <span class="split-meta">${esc(member.username)}</span>
    </li>`
    )
    .join("");

  return `
<div class="page-head"><h1>我的家庭</h1></div>
<div class="panel">
  <h2>${esc(family.name)}<span class="hint">共 ${members.length} 位成员</span></h2>
  <p class="muted small">邀请家人加入：把下面的邀请码发给对方，对方在「我的家庭」页输入即可。</p>
  <div class="invite-code">${esc(family.invite_code)}</div>
</div>
<div class="panel">
  <h2>家庭成员</h2>
  <ul class="split-list">${memberRows}</ul>
</div>
<div class="panel">
  <h2>退出家庭</h2>
  <p class="muted small">退出后你将看不到这个家庭的账目；账目仍保留在家庭里，重新输入邀请码可以再加入。</p>
  <form method="post" action="/family/leave" onsubmit="return confirm('确定退出这个家庭？');">
    <button class="btn danger" type="submit">退出家庭</button>
  </form>
</div>`;
}

module.exports = { familyPage };
