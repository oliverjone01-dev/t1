import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
const source = await readFile(
  new URL("../public/app.mjs", import.meta.url),
  "utf8",
);
test("a failed new-card save leaves a draft and retries cannot create duplicate cards", async () => {
  // Exercise the exact shipped submit controller with storage failure, not a rewritten copy.
  const start = source.indexOf("async function submitTask("),
    end = source.indexOf('$("#task-form").onsubmit', start);
  assert.ok(start >= 0 && end > start);
  let draftCalls = 0,
    creates = 0;
  const context = vm.createContext({
    requireEditor:()=>true,
    reportEditor: false,
    tasks: [],
    extraOwners: [],
    editing: null,
    editingBase: {},
    editingVersionBasis:null,
    history: [],
    crypto: { randomUUID: () => String(++creates) },
    formValues: () => ({ title: "Draft" }),
    statusGroup: () => null,
    $: () => ({ checked: false }),
    text: () => {},
    render: () => {},
    saveDraft: () => draftCalls++,
    snapshot: () =>
      JSON.stringify({ tasks: context.tasks, owners: context.extraOwners }),
    planEdit: ({ tasks, createId }) => {
      const task = { id: createId(), title: "Draft" };
      return { kind: "create", task, tasks: [...tasks, task] };
    },
    change: (fn) => {
      fn();
      context.history.push("undo");
      return false;
    },
  });
  await vm.runInContext(
    source.slice(start, end) + ";(async()=>{await submitTask();await submitTask();})()",
    context,
  );
  assert.equal(context.tasks.length, 0);
  assert.equal(context.history.length, 0);
  assert.equal(draftCalls, 2);
  assert.equal(creates, 2);
});

test("the report editor distinguishes a confirmed save from a pending sync", async () => {
  const start = source.indexOf("async function submitTask(");
  const end = source.indexOf('$("#task-form").onsubmit', start);
  for (const synced of [true, false]) {
    const form = { inert: false };
    let closed = false, whileFlushing;
    const task = { id: "report-task", title: "Task" };
    const context = vm.createContext({
      reportEditor: true,
      reportEditorResult: "closed",
      reportEditorFlushing: false,
      DEMO: false,
      requireEditor: () => true,
      tasks: [task],
      editing: task.id,
      editingBase: {},
      editingVersionBasis: null,
      formValues: () => ({ title: "Edited" }),
      planEdit: () => ({ kind: "update", task, tasks: [task] }),
      statusGroup: () => null,
      snapshot: () => "{}",
      history: [],
      $: selector => selector === "#task-form" ? form : { close: () => { closed = true; } },
      change: fn => { fn(); return true; },
      text: () => {},
      renewingSession: null,
      drafts: { remove: () => {} },
      memoryDrafts: new Map(),
      draftFailed: false,
      renderDraftBanner: () => {},
      savedToast: () => {},
      cloudEngine: {
        status: synced ? "synced" : "pending",
        pending: () => synced ? 0 : 1,
        flush() {
          whileFlushing = { closed, inert: form.inert, flushing: context.reportEditorFlushing };
        },
      },
    });
    await vm.runInContext(source.slice(start, end) + ";submitTask()", context);
    assert.deepEqual(whileFlushing, { closed: false, inert: true, flushing: true });
    assert.equal(context.reportEditorResult, synced ? "saved" : "queued");
    assert.equal(closed, true);
    assert.equal(form.inert, false);
  }
});

test("report menu keeps edits and unrelated drafts when expanding, guards conflicting drafts", async () => {
  const { resumeDraft, editorValues, EDIT_FIELDS } = await import("../public/editor.mjs");
  const task = { id:"x", title:"Initial", description:"Original", due:"2026-12-13" };
  const base = editorValues(task);
  const previous = { base, values:{...base, description:"Unsaved"} };
  let expanded;
  const context = vm.createContext({
    tasks:[task], memoryDrafts:new Map([[task.id,previous]]), resumeDraft, editorValues, EDIT_FIELDS,
    openTask:(_,draft)=>{expanded=draft}, saveDraft:()=>true,
  });
  const start = source.indexOf("function expandReportMenu(");
  const expand = vm.runInContext(source.slice(start,source.indexOf("installCardPeek(",start))+";expandReportMenu",context);
  expand(task,{...task,title:"Updated",due:"2026-12-17"})();
  assert.equal(expanded.values.description,"Unsaved");
  assert.equal(expanded.values.title,"Updated");
  assert.equal(expanded.values.due,"2026-12-17");
  assert.equal(expanded.base.due,task.due);
  previous.values.title="Another draft";
  assert.throws(()=>expand(task,{...task,title:"Changes"}), /черновике/);
  assert.equal(previous.values.title,"Another draft");
});

test('both ordinary and report links wait for the first session check and refuse a stale cache',async()=>{
 const start=source.indexOf('function reportQuickError(');
 const end=source.indexOf('function setTaskStatus(',start);
 assert.ok(start>=0&&end>start);
 const controller='(async()=>{'+source.slice(start,end)+'})()';
 for(const reportEditor of [false,true])for(const fresh of [false,true]){
   let release,opened,notice;
   const initialSession=new Promise(resolve=>{release=resolve});
   const context=vm.createContext({
     initialSession,reportEditor,preview:null,initializing:true,linkedTask:'task',SHEETS_ONLY:true,DEMO:false,
     cloudEngine:{lastReadAt:1},sessionStartedAt:10,accessMode:'view',freshPublicRead:false,
     tasks:[{id:'task'}],linkedParams:new URLSearchParams('quickX=12&quickY=15'),reportBack:{},
     canEdit:()=>context.accessMode==='edit',openTask:()=>{opened='full'},quickMenu:{open:()=>{opened='quick'}},
     toast:()=>{},notifyReportEditor:s=>{notice=s},
   });
   const done=vm.runInContext(controller,context);
   assert.equal(opened,undefined);
   context.accessMode='edit';
   if(fresh)context.cloudEngine.lastReadAt=20;
   release();await done;
   assert.equal(opened,fresh?(reportEditor?'quick':'full'):undefined);
   assert.equal(notice,fresh?'ready':'unconfirmed');
 }
});

test('a report preview never falls through to the read-only drawer or enables writes on failed verification',async()=>{
 const start=source.indexOf('function reportQuickError(');
 const end=source.indexOf('function setTaskStatus(',start);
 for(const [fresh,owner,exists,expected] of [
   [true,true,true,'verified'],[false,true,true,'blocked'],
   [true,false,true,'login'],[true,true,false,'blocked']
 ]){
   const calls=[];
   await vm.runInNewContext('(async()=>{'+source.slice(start,end)+'})()',{
     initialSession:Promise.resolve(),initializing:true,reportEditor:true,preview:{},linkedTask:'a',
     SHEETS_ONLY:true,DEMO:false,sessionStartedAt:10,cloudEngine:{lastReadAt:fresh?20:0},
     accessMode:owner?'edit':'view',freshPublicRead:fresh,canEdit:()=>owner,tasks:exists?[{id:'a'}]:[],
     linkedParams:new URLSearchParams('quickX=24&quickY=19'),
     openTask:()=>calls.push('drawer'),notifyReportEditor:()=>calls.push('refocus'),
     quickMenu:{verify:()=>calls.push('verified'),pending:(m,signIn)=>calls.push(signIn?'login':'blocked')},
   });
   assert.deepEqual(calls,[expected]);
 }
});
