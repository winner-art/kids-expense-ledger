/** 家庭组：创建、邀请码、加入、退出 */
const crypto = require("node:crypto");
const { rest } = require("./db");
const { ServiceError, q } = require("./util");
const { listUsers, invalidateUsers } = require("./store");

// 去掉容易看错的 0/O/1/I，邀请码只保留清晰字符
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;

function newInviteCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let code = "";
  for (const byte of bytes) code += CODE_CHARS[byte % CODE_CHARS.length];
  return code;
}

async function getFamily(familyId) {
  if (!familyId) return null;
  const rows = await rest(
    "families",
    q([["select", "id,name,invite_code,created_at"], ["id", `eq.${familyId}`]])
  );
  return rows[0] || null;
}

async function findFamilyByCode(code) {
  const text = String(code || "").trim().toUpperCase();
  if (!text) return null;
  const rows = await rest(
    "families",
    q([["select", "id,name,invite_code"], ["invite_code", `eq.${text}`]])
  );
  return rows[0] || null;
}

async function currentFamilyId(uid) {
  const user = (await listUsers()).find((row) => row.id === uid);
  return user ? user.family_id : null;
}

async function setFamily(uid, familyId) {
  await rest("users", q([["id", `eq.${uid}`]]), {
    method: "PATCH",
    prefer: "return=minimal",
    body: { family_id: familyId },
  });
  invalidateUsers();
}

async function createFamily(uid, name) {
  const text = String(name || "").trim();
  if (!text) throw new ServiceError("请填写家庭名称");
  if (text.length > 20) throw new ServiceError("家庭名称最多 20 个字");
  if (await currentFamilyId(uid)) throw new ServiceError("你已经在某个家庭里了，请先退出");

  let created = null;
  for (let attempt = 0; attempt < 5 && !created; attempt += 1) {
    try {
      const rows = await rest("families", "", {
        method: "POST",
        prefer: "return=representation",
        body: { name: text, invite_code: newInviteCode() },
      });
      created = rows[0] || null;
    } catch (error) {
      // 邀请码撞车时换一个再试，其它错误直接抛出
      if (!/duplicate|conflict|23505/i.test(String(error.message))) throw error;
    }
  }
  if (!created) throw new ServiceError("创建家庭失败，请再试一次");

  await setFamily(uid, created.id);
  return created;
}

async function joinFamily(uid, code) {
  const text = String(code || "").trim();
  if (!text) throw new ServiceError("请输入邀请码");
  if (await currentFamilyId(uid)) throw new ServiceError("你已经在某个家庭里了，请先退出");
  const family = await findFamilyByCode(text);
  if (!family) throw new ServiceError("邀请码不存在，请跟家人确认一下");
  await setFamily(uid, family.id);
  return family;
}

async function leaveFamily(uid) {
  if (!(await currentFamilyId(uid))) throw new ServiceError("你还没有加入家庭");
  await setFamily(uid, null);
}

module.exports = { getFamily, findFamilyByCode, createFamily, joinFamily, leaveFamily };
