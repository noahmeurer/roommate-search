import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const home = "10000000-0000-4000-8000-000000000001";
const first = "10000000-0000-4000-8000-000000000002";
const roommate = "10000000-0000-4000-8000-000000000003";
const listing = "10000000-0000-4000-8000-000000000004";
const mailbox = "10000000-0000-4000-8000-000000000006";
const ids = { a: "20000000-0000-4000-8000-000000000001", b: "20000000-0000-4000-8000-000000000002", c: "20000000-0000-4000-8000-000000000003" };
const migrations = new URL("../supabase/migrations/", import.meta.url);
type Card = { id: string; likes?: number; dislikes?: number; superlikes?: number; superliked: boolean; last_event_id: number | null; named_votes?: { name: string; state: string; superliked: boolean }[] | null };
type State = { cards: Card[]; superlikes_remaining: number; undo_event_id: number | null; coverage: { others_reviewed: number; you_reviewed: number; total: number } };

async function database() {
  const db = await PGlite.create();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, migrations), "utf8"));
  }
  await db.query(`insert into auth.users values ($1),($2)`, [first, roommate]);
  await db.query(`insert into public.households(id,name) values ($1,'Test WG')`, [home]);
  await db.query(`insert into public.memberships(household_id,user_id,display_name,role) values
    ($1,$2,'First Reviewer','organizer'),($1,$3,'Second Reviewer','roommate')`, [home, first, roommate]);
  await db.query(`insert into public.listings(id,household_id,source,source_listing_id) values ($1,$2,'flatfox','test')`, [listing,home]);
  await db.query(`insert into intake.mailboxes(id,household_id,provider_account) values ($1,$2,'test@example.test')`, [mailbox,home]);
  return db;
}

async function addCard(db: PGlite, id: string, received: string) {
  await db.query(`insert into public.applicants(id,household_id,listing_id,source_conversation_key,summary,first_accepted_received_at)
    values($1,$2,$3,($1::uuid)::text,'Synthetic applicant',$4)`, [id,home,listing,received]);
}
async function actor(db: PGlite, id: string) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
async function state(db: PGlite, view = "swipe") {
  const { rows } = await db.query<{ result: State }>("select public.review_state($1,$2) result", [home,view]);
  return rows[0].result;
}
async function vote(db: PGlite, applicant: string | null, action: string, expected: number | null, surface = "swipe", operation = randomUUID()) {
  const { rows } = await db.query<{ result: { status: string } }>(
    "select public.apply_review($1,$2,$3,$4,$5,$6) result", [home,applicant,operation,action,surface,expected]);
  return rows[0].result.status;
}

test("a skip survives a refresh, later arrivals join behind it, and only the current event can be undone", async () => {
  const db = await database();
  try {
    await addCard(db,ids.a,"2026-11-28T10:00:00Z");
    await addCard(db,ids.b,"2026-11-28T11:00:00Z");
    await actor(db,first);
    assert.deepEqual((await state(db)).cards.map((card) => card.id),[ids.a,ids.b]);
    assert.equal(await vote(db,ids.a,"skip",null),"saved");
    await db.exec("reset role");
    await addCard(db,ids.c,"2026-11-28T12:00:00Z");
    await actor(db,first);
    assert.deepEqual((await state(db)).cards.map((card) => card.id),[ids.b,ids.a]);
    assert.equal(await vote(db,ids.b,"like",null),"saved");
    const a = (await state(db)).cards[0];
    assert.equal(a.id,ids.a);
    assert.equal(await vote(db,a.id,"skip",a.last_event_id),"saved");
    const skipped = await state(db);
    assert.deepEqual(skipped.cards.map((card) => card.id),[ids.c,ids.a]);
    assert.equal(await vote(db,a.id,"skip",a.last_event_id),"conflict");
    assert.equal(await vote(db,null,"undo",skipped.undo_event_id),"saved");
    assert.deepEqual((await state(db)).cards.map((card) => card.id),[ids.a,ids.c]);
  } finally { await db.close(); }
});

test("dashboard hides named votes until the viewer votes and stops serving a revoked membership", async () => {
  const db = await database();
  try {
    await addCard(db,ids.a,"2026-11-28T23:30:00Z");
    await actor(db,first);
    await vote(db,ids.a,"like",null);
    assert.deepEqual((await state(db,"dashboard")).coverage,{total:1,others_reviewed:0,you_reviewed:1});
    await actor(db,roommate);
    const before = await state(db,"dashboard");
    assert.equal(before.cards[0].likes,1);
    assert.equal(before.cards[0].named_votes,null);
    assert.deepEqual(before.coverage,{total:1,others_reviewed:1,you_reviewed:0});
    await vote(db,ids.a,"dislike",null);
    assert.deepEqual((await state(db,"dashboard")).coverage,{total:1,others_reviewed:1,you_reviewed:1});
    assert.deepEqual((await state(db,"dashboard")).cards[0].named_votes,[
      {name:"First Reviewer",state:"liked",superliked:false},{name:"Second Reviewer",state:"disliked",superliked:false},
    ]);
    await db.exec("reset role");
    await db.query("update public.memberships set active=false where user_id=$1",[roommate]);
    await actor(db,roommate);
    await assert.rejects(() => state(db,"dashboard"), {code:"42501"});
  } finally { await db.close(); }
});

test("dashboard ranks fewer dislikes above more dislikes when likes are equal, and swipe keeps arrival order", async () => {
  const db = await database();
  const third = "10000000-0000-4000-8000-000000000007";
  const oneDislike = "20000000-0000-4000-8000-000000000004";
  const unvoted = "20000000-0000-4000-8000-000000000005";
  try {
    await db.query("insert into auth.users values ($1)", [third]);
    await db.query(`insert into public.memberships(household_id,user_id,display_name,role)
      values ($1,$2,'Third Reviewer','roommate')`, [home, third]);
    await addCard(db, ids.a, "2026-11-28T10:00:00Z");
    await addCard(db, ids.b, "2026-11-28T11:00:00Z");
    await addCard(db, ids.c, "2026-11-28T12:00:00Z");
    await addCard(db, oneDislike, "2026-11-28T13:00:00Z");
    await addCard(db, unvoted, "2026-11-28T14:00:00Z");
    await actor(db, first);
    assert.equal(await vote(db, ids.a, "like", null), "saved");
    assert.equal(await vote(db, ids.c, "like", null), "saved");
    await actor(db, roommate);
    assert.equal(await vote(db, ids.a, "dislike", null), "saved");
    assert.equal(await vote(db, ids.b, "dislike", null), "saved");
    assert.equal(await vote(db, ids.c, "dislike", null), "saved");
    assert.equal(await vote(db, oneDislike, "dislike", null), "saved");
    await actor(db, third);
    assert.equal(await vote(db, ids.a, "dislike", null), "saved");
    assert.equal(await vote(db, ids.b, "dislike", null), "saved");
    await actor(db, first);
    assert.deepEqual((await state(db, "dashboard")).cards.map(({ id, likes, dislikes }) => ({ id, likes, dislikes })), [
      { id: ids.c, likes: 1, dislikes: 1 },
      { id: ids.a, likes: 1, dislikes: 2 },
      { id: unvoted, likes: 0, dislikes: 0 },
      { id: oneDislike, likes: 0, dislikes: 1 },
      { id: ids.b, likes: 0, dislikes: 2 },
    ]);
    assert.deepEqual((await state(db)).cards.map((card) => card.id), [ids.b, oneDislike]);
  } finally { await db.close(); }
});

test("a full allowance rejects a fourth star; undo frees one and replay cannot spend it again", async () => {
  const db = await database();
  const fourth = randomUUID(), operation = randomUUID();
  try {
    for (const id of [...Object.values(ids), fourth]) await addCard(db,id,"2026-11-28T10:00:00Z");
    await actor(db, first);
    for (const id of [ids.a,ids.b]) assert.equal(await vote(db,id,"superlike",null),"saved");
    assert.equal(await vote(db,ids.c,"superlike",null,"swipe",operation),"saved");
    const full = await state(db);
    assert.equal(full.superlikes_remaining,0);
    assert.equal(await vote(db,fourth,"superlike",null),"conflict");
    assert.deepEqual(await state(db),full);
    assert.equal(await vote(db,null,"undo",full.undo_event_id),"saved");
    assert.equal(await vote(db,ids.c,"superlike",null,"swipe",operation),"saved");
    const undone = await state(db);
    assert.equal(undone.superlikes_remaining,1);
    assert.equal(undone.cards[0].id,ids.c);
    assert.equal(undone.cards[0].superliked,false);
    assert.equal(await vote(db,fourth,"superlike",null),"saved");
    await actor(db,roommate);
    assert.equal((await state(db)).superlikes_remaining,3);
    assert.equal((await state(db,"dashboard")).cards[0].named_votes,null);
  } finally { await db.close(); }
});

test("ranking prioritizes any star, not star count, and removing stars preserves likes", async () => {
  const db = await database();
  try {
    for (const [i,id] of Object.values(ids).entries()) await addCard(db,id,`2026-11-28T1${i}:00:00Z`);
    for (const user of [first,roommate]) {
      await actor(db,user);
      for (const id of Object.values(ids)) {
        const star = id===ids.c || (id===ids.b && user===first);
        assert.equal(await vote(db,id,star ? "superlike" : "like",null),"saved");
      }
    }
    const ranking = async () => (await state(db,"dashboard")).cards.map(c => [c.id,c.likes,c.superlikes]);
    assert.deepEqual(await ranking(),[[ids.b,2,1],[ids.c,2,2],[ids.a,2,0]]);
    for (const user of [first,roommate]) {
      await actor(db,user);
      const card = (await state(db,"liked")).cards.find(c => c.id===ids.c)!;
      assert.equal(card.superliked,true);
      assert.equal(card.superlikes,undefined);
      assert.equal(await vote(db,ids.c,"unsuperlike",card.last_event_id,"my_decisions"),"saved");
      if (user===first) {
        assert.deepEqual(await ranking(),[[ids.b,2,1],[ids.c,2,1],[ids.a,2,0]]);
        const votes = (await state(db,"dashboard")).cards[1].named_votes;
        assert.deepEqual(votes?.map(v=>v.superliked),[false,true]);
      }
    }
    assert.deepEqual(await ranking(),[[ids.b,2,1],[ids.a,2,0],[ids.c,2,0]]);
    const card = (await state(db,"liked")).cards.find(c => c.id===ids.c)!;
    assert.equal(await vote(db,ids.c,"superlike",card.last_event_id,"my_decisions"),"saved");
    assert.deepEqual(await ranking(),[[ids.b,2,1],[ids.c,2,1],[ids.a,2,0]]);
  } finally { await db.close(); }
});

test("household members list shows each member's current like and dislike counts to active members only", async () => {
  const db = await database();
  try {
    await addCard(db,ids.a,"2026-11-28T10:00:00Z");
    await addCard(db,ids.b,"2026-11-28T11:00:00Z");
    await actor(db,first);
    await vote(db,ids.a,"like",null);
    await vote(db,ids.b,"skip",null);
    await actor(db,roommate);
    await vote(db,ids.a,"dislike",null);
    const { rows } = await db.query<{ result: { display_name: string; role: string; likes: number; dislikes: number }[] }>(
      "select public.household_members($1) result",[home]);
    assert.deepEqual(rows[0].result.map(({display_name,role,likes,dislikes}) => ({display_name,role,likes,dislikes})),[
      {display_name:"First Reviewer",role:"organizer",likes:1,dislikes:0},
      {display_name:"Second Reviewer",role:"roommate",likes:0,dislikes:1},
    ]);
    await db.exec("reset role");
    await db.query("update public.memberships set active=false where user_id=$1",[roommate]);
    await actor(db,roommate);
    await assert.rejects(() => db.query("select public.household_members($1)",[home]),{code:"42501"});
    await actor(db,first);
    const after = await db.query<{ result: unknown[] }>("select public.household_members($1) result",[home]);
    assert.equal(after.rows[0].result.length,1);
  } finally { await db.close(); }
});

test("intake ignores the generic message, imports a later introduction once, and preserves attachment metadata", async () => {
  const db = await database();
  try {
    const { rows } = await db.query<{ id: string }>("select public.intake_run($1,null,'running') id",[mailbox]);
    const run = rows[0].id;
    const input = [
      {id:"generic",unread:true,has_attachment:false},
      {id:"intro",unread:true,has_attachment:false},
      {id:"followup",unread:false,has_attachment:true},
      {id:"notice",unread:true,has_attachment:false},
    ].map((item,i) => ({...item,received_at:`2026-11-28T1${i}:00:00Z`,
      listing_id:item.id==="notice" ? null : listing,conversation_key:"flatfox:example"}));
    await db.query("select public.intake_register($1,$2,null)",[mailbox,JSON.stringify(input)]);
    const save = async (id: string, result: object) => db.query<{ result: { read_pending: boolean; already_saved: boolean } }>(
      "select public.intake_save($1,$2,$3,$4) result",[mailbox,run,id,JSON.stringify(result)]);
    await save("generic",{outcome:"ignored",is_application_email:true,ignore_reason:"Viewing request"});
    await save("notice",{outcome:"ignored",is_application_email:false,ignore_reason:"Account notice"});
    const accepted={outcome:"accepted",is_application_email:true,body_text:"I study music.",summary:"Studies music.",display_name:"Applicant"};
    assert.equal((await save("intro",accepted)).rows[0].result.read_pending,true);
    assert.equal((await save("intro",accepted)).rows[0].result.already_saved,true);
    await save("followup",{outcome:"accepted",is_application_email:true,body_text:""});
    await db.query("select public.intake_read_result($1,'intro',false)",[mailbox]);
    const app = await db.query(`select a.display_name,m.body_text,m.has_attachment from public.applicants a
      join public.application_messages m on m.applicant_id=a.id order by m.received_at`);
    assert.deepEqual(app.rows,[
      { display_name:"Applicant",body_text:"I study music.",has_attachment:false },
      { display_name:"Applicant",body_text:"",has_attachment:true },
    ]);
    const ledger = await db.query("select gmail_message_id,gmail_read_sync from intake.inbound_messages order by received_at");
    assert.deepEqual(ledger.rows,[
      {gmail_message_id:"generic",gmail_read_sync:"pending"},
      {gmail_message_id:"intro",gmail_read_sync:"pending"},
      {gmail_message_id:"followup",gmail_read_sync:"not_needed"},
      {gmail_message_id:"notice",gmail_read_sync:"not_needed"},
    ]);
  } finally { await db.close(); }
});
