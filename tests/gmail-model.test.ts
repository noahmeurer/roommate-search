import { test } from "node:test";
import assert from "node:assert/strict";
import { emailDetails, type GmailMessage, type GmailPart } from "../src/lib/gmail-model";

const plain = (text: string): GmailPart => ({mimeType:"text/plain",body:{data:Buffer.from(text).toString("base64url")}});
const listings = [
  {id:"flat",source:"flatfox",source_listing_id:"123",posted_at:null},
  {id:"wg",source:"wgzimmer",source_listing_id:"test-abc",posted_at:null},
] as const;
function message(from: string, body: string): GmailMessage {
  return {id:"test",threadId:"test",internalDate:"1796216400000",labelIds:["UNREAD"],payload:{
    mimeType:"multipart/mixed",headers:[{name:"From",value:from},{name:"Subject",value:"New message"}],
    parts:[plain(body),{mimeType:"application/pdf",filename:"profile.pdf",body:{attachmentId:"unopened"}}],
  }};
}
test("Flatfox conversations and attachment presence come from the notification without an attachment payload", () => {
  const actual = emailDetails(message("Applicant <case@user.flatfox.ch>",
    "My hobbies include skiing.\n[Open conversation](https://flatfox.ch/en/my/flat/123/thread/456/)"), [...listings]);
  assert.equal(actual.listing_id,"flat");
  assert.equal(actual.conversation_key,"flatfox:456");
  assert.equal(actual.has_attachment,true);
  assert.equal(actual.body.includes("unopened"),false);
});
test("an unrelated account notice mentioning a listing cannot be mistaken for a verified application", () => {
  const actual = emailDetails(message("Google <notice@google.com>",
    "You shared account information with Flatfox: https://flatfox.ch/en/my/flat/123/thread/456/"), [...listings]);
  assert.equal(actual.listing_id,null);
  assert.equal(actual.conversation_key,null);
});

test("WGZimmer takes its conversation key from the provider footer rather than applicant text", () => {
  const actual = emailDetails(message("WGZimmer <notice@wgzimmer.ch>", [
    "https://www.wgzimmer.ch/wg-zimmer/zuerich/test-abc.html",
    "--------------------",
    "I am a student. https://www.wgzimmer.ch/wgzimmer/account/messages.html?gespraech=other",
    "--------------------",
    "https://www.wgzimmer.ch/wgzimmer/account/messages.html?gespraech=the-thread",
  ].join("\n")), [...listings]);
  assert.equal(actual.listing_id,"wg");
  assert.equal(actual.conversation_key,"wgzimmer:the-thread");
});
