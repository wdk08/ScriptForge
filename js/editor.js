import {registerOpenScreenplay} from './open-screenplay.js';
import {nativeSnapshot,nativeReplacement} from './native-input.js';
import {phoneEditor,setupMobileEditor} from './mobile-editor.js';
import {setupSceneMenu} from './scene-menu.js';
import {createWritingStore} from './writing-storage.js';
import {forgeEnvironment} from './forge-config.js';
import {account,initializeAccount} from './forge-account.js';
import {prepareLibrary,unifiedLibrary,unifiedRepository,localEditorRepository} from './forge-library.js';
import {setupCloudEditor} from './forge-projects.js';
import {publishingDialog} from './forge-publish.js';
import {setupSelectionHighlight} from './selection-highlight.js';
import { affectedPageCount, confirmLargeDeletion } from './large-deletion.js';
import { deletionThreshold } from './writing-preferences.js';
import { setupProfanityAnalyzer, setupWritingRules } from './writing-tools.js';
import { visualClickCaret } from './selection.js';
import { inlineUnits, adjacentInlineOffset } from './inline-layout.js';
import {createWritingController} from './writing-controller.js';
import {setupWritingStatistics} from './writing-statistics.js';
import { flushForUpdate } from './update-safety.js';
import { setupEditorFeatures } from './editor-features.js';
import { setupActiveElement } from './active-element.js';
import { backups as localBackups, BackupService, IndexedDBBackupStore } from './backups.js';
import { setupTitlePage } from './title-page.js';
import { setupSceneAutocomplete } from './scene-autocomplete.js';
import { setupToolbarMenus } from './toolbar-menus.js';
import { createDocument, createElement, validateDocument } from './document.js';
import { setupCharacterRename } from './character-rename-dialog.js';
import { carryCharacterVoice, renameCharacter } from './characters.js';
import { screenplaySettings } from './screenplay-settings.js';
import { parseFountain } from './fountain.js';
import { EditorHistory, editableElements, caret, selectedText, orderedSelection } from './editing.js';
import { createMeasurer, layoutUnits, paginate, updateMeasuredPages } from './pagination.js';
import { ensureScreenplayFonts } from './screenplay-format.js';
import { renderPages, invalidateNativeEdit } from './renderer.js';
import { readSelection, restoreSelection, adjacentCaret, domPoint, verticalCaret } from './selection.js';
import { libraryRepository as localRepository, openMigratedOriginal } from './managed-library.js';
import { isDesktop } from './desktop.js';
import { fileService, fountainFilename } from './files.js';
import { DocumentSession, draftRecord, fountainForSaving } from './session.js';
import { createDraft, importManagedFile } from './library.js';

import { exportPDF } from './pdf-export.js';
import { setupVoiceLibrary } from './voice-library.js';
import { setupTableRead } from './table-read.js';
await prepareLibrary();
const initialId=new URLSearchParams(location.search).get('id');
const initialRecord=initialId?await unifiedRepository.get(initialId):null;
let cloudOwner=initialRecord?.cloud?.ownerUid??null;
// Capture the owning account's worker. An account switch must not redirect a
// pending local editor write into the newly signed-in account's repository.
let repository=cloudOwner?account.sync.repository:localEditorRepository(),backups=localBackups;
if(cloudOwner)backups=new BackupService(new IndexedDBBackupStore(undefined,'scriptforge-backups:'+forgeEnvironment().mode+':'+cloudOwner));
const $ = id => document.getElementById(id);
const toolbarMenus = setupToolbarMenus();
const root = $('pages');
setupSceneMenu({list:$('scene-list'),getDocument:()=>history?.current.document,apply,notify,select:selection=>{currentSelection=selection;restoreSelection(root,selection,{scroll:true});activeElement.update();updateTools();}});
setupSelectionHighlight(root);
setupWritingRules();
const refreshProfanity = setupProfanityAnalyzer({
  getDocument: () => history.current.document,
  navigate(match) {
    currentSelection = { anchor: { id: match.elementId, offset: match.start }, focus: { id: match.elementId, offset: match.end } };
    // Focus the editor and select the actual matched source range.
    root.focus({ preventScroll: true });
    restoreSelection(root, currentSelection, { scroll: true });
    activeElement.update();
  },
});
const writing = createWritingController({...(cloudOwner?{store:createWritingStore(undefined,'scriptforge-writing:'+forgeEnvironment().mode+':'+cloudOwner)}:{}),error: failure => notify(`Writing statistics: ${failure.message}`)});
let statisticsKind = 'layout', statisticsDetails = {};
setupWritingStatistics({button: $('writing-statistics'), controller: writing, onClear: () => history && writing.open(history.current.document, pageLayout.length)});
for (const event of ['pointerdown','keydown','wheel']) root.addEventListener(event, () => writing.interact(), {passive:true});
document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) writing.suspend(); }, {passive:true});
window.addEventListener('blur', () => writing.suspend());
window.addEventListener('focus', () => { if(root.contains(document.activeElement) && !document.querySelector('dialog[open]')) writing.interact(); });
window.addEventListener('pagehide', () => writing.abandon());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') writing.suspend(); });
const activeElement = setupActiveElement(root);
const formatShortcuts = { 1: 'scene', 2: 'action', 3: 'character', 4: 'parenthetical', 5: 'dialogue', 6: 'transition' };
for (const [key, type] of Object.entries(formatShortcuts)) {
  const button = document.querySelector(`[data-format="${type}"]`);
  button.title = `${type === 'scene' ? 'Scene Heading' : button.textContent} (⌘/Ctrl + ${key})`;
}
let plainPaste = false;
const titlePage = setupTitlePage($('title-page'), (field, value) => {
  if (!history) return;
  try {
    const state = history.apply(currentSelection, { type: 'titlePage', field, value });
    dirty = true; session.changed(state.document, currentSelection);
    features?.update(); titlePage.update(state.document); $('document-title').value = state.document.title;
    updateTools();
  } catch (error) { notify(error.message); }
}, redo => undo(redo));
$('paste-plain-text').addEventListener('click', event => {
  plainPaste = !plainPaste; event.target.setAttribute('aria-pressed', String(plainPaste));
  event.target.textContent = `Paste as Plain Text: ${plainPaste ? 'On' : 'Off'}`;
  closeMenu(); restoreSelection(root, currentSelection);
});
const sceneAutocomplete = setupSceneAutocomplete({ root, getDocument: () => history?.current.document, getSelection: () => readSelection(root) ?? currentSelection, apply: command => apply(command) });
const demo = `INT. RELAY STATION - NIGHT #1#

A tiny light pulses in the dark. Rain works its way down the windows of a room that hasn't changed in thirty years.

NOAH
(into the radio)
If anyone can hear this, the signal is still alive.

AVA
You said that an hour ago.

NOAH
And I meant it an hour ago.

A crackle. Not static this time. Something deliberate.

NOAH
Did you hear that?

AVA ^
Don't touch the dial.
(listening)
There it is again.

They look at each other. For the first time tonight, neither of them knows what to say.

EXT. RELAY STATION - NIGHT #2#

Beyond the fence, the trees stand perfectly still. The rain has stopped.

AVA
Noah. Come and look at this.

NOAH
I'm on my way.

An unseen light travels across the hills. One by one, the distant towers begin to answer.

>CUT TO:
`;

let features, editingLocked = false;
let typingStyles=null, typingPoint=null;
let history, currentSelection, pageLayout = [], dirty = false, composition = null;
let outlineSignature = '', wordCounts = new Map();
let pendingNative=null;
let composingJustEnded = false, noticeTimer, renderTimer, preferredX = null;
let session, allowLeave = false, ioBusy = false,lastFountainExport=null;
const measure = createMeasurer($('measurement'));
function notify(message) {
  $('notice').textContent = message; $('notice').hidden = false;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 6500);
}
function load(doc, record) {
  session?.dispose();
  if (!editableElements(doc).length) doc.elements.push(createElement('action', ''));
  const elements = editableElements(doc);
  const freshTemplate = elements.length === 2 && elements[0].type === 'transition' && elements[0].text === 'FADE IN:' && elements[1].type === 'action' && !elements[1].text;
  const start = freshTemplate ? elements[1] : elements[0];
  currentSelection = caret(start.id);
  history = new EditorHistory(doc, currentSelection); dirty = false;
  session = new DocumentSession(repository, fileService, { ...record, managed: true }, doc, { onState: updateFileState, automatic: false });
  const saved = record.recovery.selection;
  const restoreSaved = saved?.focus && elements.some(el => el.id === saved.focus.id)
    && elements.some(el => el.id === saved.anchor?.id);
  if (restoreSaved) currentSelection = saved;
  session.selection = currentSelection;
  const owner=cloudOwner??account.user?.uid??null;let restoreCloudFocus=false;
  registerOpenScreenplay({id:record.id,uid:owner,
    flush:async()=>{await session.flush({disk:false});if(!cloudOwner&&owner===account.user?.uid&&account.autoSync)await unifiedLibrary.claim(session.record);},
    lock:({review=false}={})=>{
      const modal=document.querySelector('dialog[open]'),reviewing=review&&modal?.getAttribute('aria-label')==='Review overlapping changes';
      if(composition||pendingNative||editingLocked||ioBusy||modal&&!reviewing)throw Object.assign(new Error('Finish the current edit before merging cloud changes.'),{code:'merge-retry'});
      restoreCloudFocus=root.contains(document.activeElement);editingLocked=true;root.contentEditable='false';
      return()=>{editingLocked=false;if((account.user?.uid??null)===owner)root.contentEditable='true';};
    },
    accept:async merged=>{
      if((account.user?.uid??null)!==owner)throw new Error('The account changed.');
      const saved=cloudOwner?merged:await unifiedLibrary.acceptMirror(session.record.id,merged,session.record.revision);
      const doc=structuredClone(saved.recovery.document);if(!editableElements(doc).length)doc.elements.push(createElement('action',''));
      const available=editableElements(doc),old=currentSelection;
      const point=p=>{const el=available.find(el=>el.id===p.id)??available[0];return {id:el.id,offset:Math.min(p.offset,el.text.length)};};
      const selection={anchor:point(old.anchor),focus:point(old.focus)};
      history.apply(old,{type:'syncMerge',document:doc,selection});currentSelection=selection;
      session.record=saved;session.document=doc;session.selection=selection;session.generation++;session.persistedGeneration=session.generation;session.storageError=null;
      statisticsKind='sync';render(false);if(restoreCloudFocus)restoreSelection(root,selection,{scroll:true});sceneAutocomplete.update({edited:true});
    }
  });
  document.body.classList.remove('loading-editor');
  root.contentEditable = 'true';
  render(false);
  if (restoreSaved) restoreSelection(root, currentSelection, { scroll: true });
  void writing.open(doc, pageLayout.length);
  updateFileState();
  features?.loaded();
  window.history.replaceState(null, '', `./editor.html?id=${encodeURIComponent(record.id)}${cloudOwner?'&cloud=1':''}`);

}

function activeType() {
  const elements = editableElements(history.current.document);
  const index = elements.findIndex(el => el.id === currentSelection.focus.id);
  const el = elements[index];
  if (!el) return 'action';
  if (['character', 'parenthetical', 'dialogue'].includes(el.type)) {
    let i = index;
    while (i >= 0 && ['character', 'parenthetical', 'dialogue'].includes(elements[i].type)) {
      if (elements[i].type === 'character') return elements[i].dual ? `dual${el.type[0].toUpperCase()}${el.type.slice(1)}` : el.type;
      i--;
    }
  }
  return el.type;
}
function updateTools() {
  if (!history) return;
  const type = activeType();
  for (const button of document.querySelectorAll('[data-format]')) button.setAttribute('aria-pressed', String(button.dataset.format === type));
  $('element-status').textContent = type.replace(/^dual/, 'Dual ').replace(/^[a-z]/, letter => letter.toUpperCase());
  $('undo').disabled = !history.past.length; $('redo').disabled = !history.future.length;
}
let lastLaidOutDocument;
function render(focus = true) {
  if (composition) return;
  const doc = history.current.document;
  $('bold-scene-headings').checked = screenplaySettings(doc).boldSceneHeadings;
  $('scene-numbers').checked = screenplaySettings(doc).sceneNumbers;
  const viewport = document.querySelector('.document-viewport');
  const scrollTop = viewport.scrollTop, horizontal = viewport.scrollLeft, sceneScrollTop = $('scene-list').scrollTop;
  const reusedLayout = updateMeasuredPages(pageLayout, lastLaidOutDocument, doc, measure);
  pageLayout = reusedLayout ?? paginate(layoutUnits(doc, measure));
  renderPages(root, pageLayout, doc, { reusePageObjects: Boolean(reusedLayout) });
  lastLaidOutDocument = doc;
  titlePage.update(doc);
  const requestedZoom = $('zoom').value;
  const maxZoom = Math.max(.25, (viewport.clientWidth - 36) / 816);
  const zoom = String(requestedZoom === 'fit' ? Math.min(1, maxZoom) : Number(requestedZoom));
  if (root.style.getPropertyValue('--page-zoom') !== zoom) root.style.setProperty('--page-zoom', zoom);
  $('title-page').style.zoom = root.style.getPropertyValue('--page-zoom');
  if (document.activeElement !== $('document-title')) $('document-title').value = doc.title;
  const scenes = doc.elements.filter(el => el.type === 'scene');
  $('scene-count').textContent = String(scenes.length);
  const nextOutline = JSON.stringify(scenes.map(scene => [scene.id,scene.text]));
  if (outlineSignature !== nextOutline) {
  outlineSignature = nextOutline;
  const fragment = document.createDocumentFragment();
  scenes.forEach((scene, index) => {
    const button = document.createElement('button'); button.className = 'scene-link';
    button.dataset.sceneId = scene.id;
    const number = document.createElement('span'); number.textContent = String(index + 1).padStart(2, '0');
    const title = document.createElement('strong'); title.textContent = scene.text;
    button.append(number, title); button.addEventListener('click', () => {
      currentSelection = caret(scene.id); restoreSelection(root, currentSelection, { scroll: true }); updateTools();
    }); fragment.append(button);
  });
  $('scene-list').replaceChildren(fragment);
  }
  $('scene-list').scrollTop = sceneScrollTop;
  const nextCounts = new Map(); let words = 0;
  for (const el of editableElements(doc)) {
    const previous = wordCounts.get(el.id), count = previous?.text === el.text ? previous.count : el.text.trim().split(/\s+/).filter(Boolean).length;
    nextCounts.set(el.id,{text:el.text,count}); words += count;
  }
  wordCounts = nextCounts;
  void writing.observe(doc, pageLayout.length, statisticsKind, statisticsDetails);
  statisticsKind = 'layout'; statisticsDetails = {};
  $('document-stats').textContent = `${pageLayout.length} ${pageLayout.length === 1 ? 'page' : 'pages'}  ·  ${words.toLocaleString()} words`;
  updateFileState();
  if (focus) restoreSelection(root, currentSelection);
  activeElement.update();
  viewport.scrollTop = scrollTop; viewport.scrollLeft = horizontal;
  updateTools();
  features?.update();
  refreshProfanity();
}
function apply(command, selection = readSelection(root) ?? currentSelection) {
  if (editingLocked || !history) return;
  if (!command.deletionApproved) {
    const original = history.current.document;
    const pages = affectedPageCount(original, selection, command, pageLayout);
    if (pages > deletionThreshold()) {
      const viewport = root.closest('.document-viewport');
      const scroll = [viewport.scrollLeft, viewport.scrollTop];
      editingLocked = true;
      const copyCut = command.statisticsKind === 'cut'
        ? () => navigator.clipboard.writeText(selectedText(original, selection)) : null;
      return confirmLargeDeletion(pages, copyCut).then(accepted => {
        if (!accepted || history.current.document !== original) return;
        editingLocked = false;
        return apply({ ...command, deletionApproved: true }, selection);
      }).catch(error => notify('Edit stopped: ' + error.message)).finally(() => {
        editingLocked = false;
        if (history.current.document === original) {
          currentSelection = selection;
          root.focus({ preventScroll: true });
          restoreSelection(root, selection);
          [viewport.scrollLeft, viewport.scrollTop] = scroll;
          activeElement.update();
        }
      });
    }
  }
  if (features?.needsBackup(command, selection)) {
    const original = history.current.document;
    editingLocked = true; root.contentEditable = 'false';
    return features.beforeChange(command, selection).then(() => {
      if (history.current.document !== original) throw new Error('The screenplay changed while backing up. Please try the edit again.');
      editingLocked = false; root.contentEditable = 'true';
      return apply({ ...command, safetyCaptured: true }, selection);
    }).catch(error => { notify(`Edit stopped: ${error.message}`); }).finally(() => { editingLocked = false; root.contentEditable = 'true'; });
  }
  preferredX = null;
  if(command.type==='insert'&&typingStyles){
    if(JSON.stringify(selection)===typingPoint)command={...command,styles:typingStyles};else typingStyles=null;
  }
  try {
    statisticsKind = command.statisticsKind ?? command.type;
    const element = history.current.document.elements.find(el => el.id === selection.anchor.id);
    statisticsDetails = {text: command.type === 'insert' ? command.text : '', prefix: element?.text.slice(0, selection.anchor.offset) ?? ''};
    const state = history.apply(selection, command);
    currentSelection = state.selection; dirty = true;
    if(typingStyles)typingPoint=JSON.stringify(currentSelection);
    session.changed(state.document, currentSelection);
    render(false); restoreSelection(root, currentSelection, { scroll: true }); activeElement.update(); sceneAutocomplete.update({ edited: true });
  } catch (error) { notify(error.message); }
}
function undo(redo = false) {
  typingStyles=null;
  if (editingLocked) return;
  statisticsKind = redo ? 'redo' : 'undo';
  const state = redo ? history.redo() : history.undo();
  const titleFocused = document.activeElement?.matches('[data-title-field], #document-title');
  currentSelection = state.selection; dirty = true; render(false); if (!titleFocused) { restoreSelection(root, currentSelection, { scroll: true }); activeElement.update(); }
  session.changed(state.document, currentSelection); sceneAutocomplete.update({ edited: true });
}

document.addEventListener('selectionchange', () => {
  if (composition || pendingNative || !history) return;
  const selection = readSelection(root);
  if (selection) { currentSelection = selection; updateTools(); sceneAutocomplete.update(); }
});
root.addEventListener('beforeinput', event => {
  if (event.isComposing || composition || event.inputType === 'insertCompositionText') return;
  if (composingJustEnded && event.inputType === 'insertFromComposition') {event.preventDefault();return;}
  let selection = readSelection(root) ?? currentSelection;
  const target = event.getTargetRanges?.()[0];
  if (target) {
    const anchor = domPoint(target.startContainer, target.startOffset, root), focus = domPoint(target.endContainer, target.endOffset, root);
    if (anchor && focus) selection = { anchor, focus };
  }
  const text=typeof event.data==='string'?event.data:(event.dataTransfer?.getData('text/plain')||undefined);
  if(!event.cancelable||(['insertText','insertReplacementText','insertFromDictation'].includes(event.inputType)&&typeof text!=='string')){
    pendingNative={...nativeSnapshot(root,history.current.document,selection),inputType:event.inputType,data:text};return;
  }
  event.preventDefault();
  if (['insertText', 'insertReplacementText','insertFromDictation'].includes(event.inputType)) apply({ type: 'insert', text }, selection);
  else if (event.inputType === 'insertParagraph') apply({ type: 'enter' }, selection);
  else if (event.inputType === 'insertLineBreak') apply({ type: 'lineBreak' }, selection);
  else if (event.inputType === 'deleteContentBackward') apply({ type: 'backspace' }, selection);
  else if (event.inputType === 'deleteContentForward') apply({ type: 'delete' }, selection);
  else if(['formatBold','formatItalic'].includes(event.inputType)){
    const key=event.inputType==='formatBold'?'b':'i';root.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true}));
  }
  else if (event.inputType === 'historyUndo') undo();
  else if (event.inputType === 'historyRedo') undo(true);
  else if (event.inputType.startsWith('delete') && !['deleteByCut', 'deleteByDrag'].includes(event.inputType)) {
    const range = orderedSelection(history.current.document, selection);
    if (range.first === range.last && range.start.offset === range.end.offset) {
      const el = range.elements[range.first], backwards = /Backward$/.test(event.inputType), at = range.start.offset;
      const length = backwards ? (el.text.slice(0, at).match(/\S*\s*$/)?.[0].length ?? 1) : (el.text.slice(at).match(/^\s*\S*/)?.[0].length ?? 1);
      selection = { anchor: { id: el.id, offset: at }, focus: { id: el.id, offset: backwards ? at - length : at + length } };
    }
    apply({ type: 'insert', text: '' }, selection);
  }
});
root.addEventListener('input',event=>{
  if(composition||event.isComposing||!history)return;
  if(composingJustEnded){invalidateNativeEdit(root);render(false);restoreSelection(root,currentSelection);return;}
  const snapshot=pendingNative??nativeSnapshot(root,history.current.document,currentSelection);pendingNative=null;
  if(snapshot.document!==history.current.document){invalidateNativeEdit(root);render();return;}
  const replacement=nativeReplacement(snapshot);invalidateNativeEdit(root,snapshot.fragment);
  if(snapshot.inputType==='insertParagraph'){apply({type:'enter'},snapshot.selection);return;}
  if(snapshot.inputType==='insertLineBreak'){apply({type:'lineBreak'},snapshot.selection);return;}
  if(snapshot.inputType?.startsWith('delete')&&snapshot.inputType!=='deleteByCut'){
    const same=snapshot.selection.anchor.id===snapshot.selection.focus.id&&snapshot.selection.anchor.offset===snapshot.selection.focus.offset;
    if(same&&snapshot.inputType==='deleteContentBackward'){apply({type:'backspace'},snapshot.selection);return;}
    if(same&&snapshot.inputType==='deleteContentForward'){apply({type:'delete'},snapshot.selection);return;}
    if(!same){apply({type:'insert',text:''},snapshot.selection);return;}
  }
  if(replacement)apply({type:'insert',text:replacement.text},replacement.selection);
  else if(typeof snapshot.data==='string')apply({type:'insert',text:snapshot.data},snapshot.selection);
  else if(snapshot.inputType==='insertParagraph')apply({type:'enter'},snapshot.selection);
  else if(snapshot.inputType==='insertLineBreak')apply({type:'lineBreak'},snapshot.selection);
  else render();
});
root.addEventListener('compositionstart',()=>{composition=nativeSnapshot(root,history.current.document,readSelection(root)??currentSelection);pendingNative=null;});
root.addEventListener('compositionend',event=>{
  const original=composition;composition=null;composingJustEnded=true;invalidateNativeEdit(root,original?.fragment);
  if(original&&event.data){const replacement=nativeReplacement(original);apply({type:'insert',text:replacement?.text??event.data},replacement?.selection??original.selection);}
  else render();
  setTimeout(()=>{composingJustEnded=false;},0);
});
root.addEventListener('keydown', event => {
  if (event.isComposing || composition) return;
  if (sceneAutocomplete.keydown(event)) return;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  const selection = readSelection(root) ?? currentSelection;
  if (mod && !event.shiftKey && !event.altKey && [']','[','\\'].includes(event.key)) {
    event.preventDefault(); event.stopPropagation(); apply({ type: 'rightMargin', ...(event.key === '\\' ? { reset: true } : { delta: event.key === ']' ? -5 : 5 }) }, selection); return;
  }
  if (mod && !event.shiftKey && !event.altKey && formatShortcuts[key]) {
    event.preventDefault(); apply({ type: 'format', elementType: formatShortcuts[key] }, selection); return;
  }
  if(mod&&!event.altKey&&!event.shiftKey&&['b','i'].includes(key)){
    event.preventDefault();event.stopPropagation();const style=key==='b'?'bold':'italic';
    if(selection.anchor.id!==selection.focus.id||selection.anchor.offset!==selection.focus.offset){typingStyles=null;apply({type:'inlineFormat',style},selection);}
    else {const el=history.current.document.elements.find(el=>el.id===selection.focus.id),units=inlineUnits(el.text),at=selection.focus.offset;
      if(!typingStyles||typingPoint!==JSON.stringify(selection)){const active=units.find(u=>u.start<at&&u.end>=at)||{};typingStyles={bold:!!active.bold,italic:!!active.italic};}
      typingStyles[style]=!typingStyles[style];typingPoint=JSON.stringify(selection);
    }return;
  }
  if (mod && key === 'z') { event.preventDefault(); undo(event.shiftKey); return; }
  if (mod && key === 'y') { event.preventDefault(); undo(true); return; }
  if (mod && key === 's') { event.preventDefault(); saveToLibrary(); return; }
  if (event.key === 'Tab' && !mod && !event.altKey) {
    const element = history.current.document.elements.find(el => el.id === selection.focus.id);
    if (element) { event.preventDefault(); apply({ type: 'tab', reverse: event.shiftKey }, selection); }
    return;
  }
  if (event.key === 'Enter') { event.preventDefault(); apply(event.shiftKey ? { type: 'lineBreak' } : { type: 'enter' }); return; }
  if (['Home', 'End'].includes(event.key) || (event.metaKey && ['ArrowLeft', 'ArrowRight'].includes(event.key))) {
    event.preventDefault(); preferredX = null;
    const end = ['End', 'ArrowRight'].includes(event.key);
    const els = editableElements(history.current.document);
    let target;
    if (mod && !event.key.startsWith('Arrow')) {
      const el = end ? els.at(-1) : els[0]; target = caret(el.id, end ? el.text.length : 0);
    } else {
      const el = els.find(el => el.id === selection.focus.id);
      const lines = pageLayout.flatMap(page => page.items.flatMap(item => item.columns.flat())).filter(line => line.id === el.id);
      const line = lines.find(line => selection.focus.offset >= line.start && selection.focus.offset < line.end) ?? lines.at(-1);
      let offset = end ? line.end : line.start;
      if (end && offset < el.text.length) offset--;
      target = caret(el.id, offset);
    }
    currentSelection = event.shiftKey ? { anchor: selection.anchor, focus: target.focus } : target;
    restoreSelection(root, currentSelection, { scroll: true }); return;
  }
  if ((event.ctrlKey || event.altKey) && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault(); preferredX = null;
    const el = history.current.document.elements.find(el => el.id === selection.focus.id);
    const at = selection.focus.offset, direction = event.key === 'ArrowLeft' ? -1 : 1;
    const text = direction < 0 ? el.text.slice(0, at) : el.text.slice(at);
    const length = direction < 0 ? text.match(/\S*\s*$/)?.[0].length ?? 0 : text.match(/^\s*\S*/)?.[0].length ?? 0;
    const target = length && adjacentInlineOffset(el.text,at,direction)!==null ? caret(el.id, at + direction * length) : adjacentCaret(history.current.document, selection, direction);
    currentSelection = event.shiftKey ? { anchor: selection.anchor, focus: target.focus } : target;
    restoreSelection(root, currentSelection, { scroll: true }); return;
  }
  if (!mod && !event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    const selection = readSelection(root) ?? currentSelection;
    const target = verticalCaret(root, pageLayout, selection, event.key === 'ArrowUp' ? -1 : 1, preferredX);
    preferredX = target.preferredX;
    currentSelection = event.shiftKey ? { anchor: selection.anchor, focus: target.selection.focus } : target.selection;
    restoreSelection(root, currentSelection, { scroll: true }); return;
  }
  if (mod && key === 'a') {
    event.preventDefault(); const els = editableElements(history.current.document);
    currentSelection = { anchor: { id: els[0].id, offset: 0 }, focus: { id: els.at(-1).id, offset: els.at(-1).text.length } };
    restoreSelection(root, currentSelection); return;
  }
  if (!mod && !event.altKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    preferredX = null;
    event.preventDefault();
    const selection = readSelection(root) ?? currentSelection;
    const range = orderedSelection(history.current.document, selection);
    const direction = event.key === 'ArrowLeft' ? -1 : 1;
    if (!event.shiftKey && (range.first !== range.last || range.start.offset !== range.end.offset)) {
      currentSelection = caret(direction < 0 ? range.start.id : range.end.id, direction < 0 ? range.start.offset : range.end.offset);
    } else {
      const el = history.current.document.elements.find(el => el.id === selection.focus.id);
      const at = selection.focus.offset;
      const offset=adjacentInlineOffset(el.text,at,direction);
      const target = offset!==null ? caret(el.id, offset) : adjacentCaret(history.current.document, selection, direction);
      currentSelection = event.shiftKey ? { anchor: selection.anchor, focus: target.focus } : target;
    }
    restoreSelection(root, currentSelection, { scroll: true });
  }
});
let clickStart=null;
root.addEventListener('pointerup',event=>{
 const start=clickStart;clickStart=null;
 if(!start||event.detail>1||event.shiftKey||event.metaKey||event.ctrlKey||Math.hypot(event.clientX-start.x,event.clientY-start.y)>3)return;
 const native=window.getSelection();if(native&&!native.isCollapsed)return;
 const selection=visualClickCaret(root,event.clientX,event.clientY);
 if(selection){currentSelection=selection;restoreSelection(root,selection);activeElement.update();}
});
root.addEventListener('pointerdown', event => {
  clickStart=event.button===0?{x:event.clientX,y:event.clientY}:null;
  preferredX = null;
  const fragment = event.target.closest('[data-element-id]');
  const cue = history?.current.document.elements.find(el => el.id === fragment?.dataset.elementId && el.type === 'character');
  if ((event.metaKey || event.ctrlKey) && cue) {
    event.preventDefault(); apply({ type: 'toggleContinuation', id: cue.id }, currentSelection);
  }
});
root.addEventListener('paste', event => {
  event.preventDefault(); apply({ type: 'paste', text: event.clipboardData.getData('text/plain'), plain: plainPaste });
});
root.addEventListener('copy', event => {
  const selection = readSelection(root) ?? currentSelection;
  event.preventDefault(); event.clipboardData.setData('text/plain', selectedText(history.current.document, selection));
});
root.addEventListener('cut', event => {
  const selection = readSelection(root) ?? currentSelection;
  event.preventDefault();
  const command = { type: 'insert', text: '', statisticsKind: 'cut' };
  const pages = affectedPageCount(history.current.document, selection, command, pageLayout);
  if (pages <= deletionThreshold()) event.clipboardData.setData('text/plain', selectedText(history.current.document, selection));
  apply(command, selection);
});
root.addEventListener('drop', event => {
  event.preventDefault();
  const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
  const target = range && domPoint(range.startContainer, range.startOffset, root);
  apply({ type: 'paste', text: event.dataTransfer.getData('text/plain') }, target ? caret(target.id, target.offset) : currentSelection);
});
root.addEventListener('dragover', event => event.preventDefault());

for (const button of document.querySelectorAll('[data-format], #undo, #redo')) button.addEventListener('mousedown', event => event.preventDefault());
$('format-toolbar').addEventListener('click', event => {
  const button = event.target.closest('[data-format]');
  if (button) apply({ type: 'format', elementType: button.dataset.format });
});
$('undo').addEventListener('click', () => undo()); $('redo').addEventListener('click', () => undo(true));
$('zoom').addEventListener('change', () => render());
$('outline-toggle').addEventListener('click', () => {
  $('outline').hidden = !$('outline').hidden;
  $('outline-toggle').setAttribute('aria-pressed', String(!$('outline').hidden)); render();
});
$('help').addEventListener('click', () => $('help-dialog').showModal());
$('document-title').addEventListener('input', event => {
  if (!history) return;
  const state = history.apply(currentSelection, { type: 'titlePage', field: 'title', value: event.target.value });
  session.changed(state.document, currentSelection); dirty = true;
  void writing.observe(state.document, pageLayout.length, 'title');
  features?.update(); titlePage.update(state.document); updateTools();
});
$('document-title').addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(event.shiftKey); $('document-title').value = history.current.document.title; }
});
$('new-document').addEventListener('click', async () => {
  try {
    await session?.flush(); await writing.pause(); const record = await createDraft(cloudOwner?localRepository:repository);
    if(cloudOwner){location.href=`./editor.html?id=${encodeURIComponent(record.id)}`;return;}
    load(record.recovery.document, record); closeMenu(); render();
  } catch (error) { notify(`Could not start a new screenplay: ${error.message}`); }
});
async function exportFountain() {
  let warning,diagnostics=[];
  try {
    const doc = history.current.document;
    const source=fountainForSaving(doc,{onWarning:text=>{warning=text;},onDiagnostics:details=>{diagnostics=details;}});
    const result = await fileService.download(source, fountainFilename(doc.title));
    lastFountainExport={status:'exported',documentId:doc.id,warning:warning??null,diagnostics};
    closeMenu(); document.querySelector('.export-menu').open = false;
    notify(warning || (result.kind === 'download' ? 'Fountain download started.' : `Exported ${result.name}.`));
  } catch (error) { lastFountainExport={status:error.name==='AbortError'?'cancelled':'failed',error:error.message,mismatch:error.fountainMismatch,diagnostics};if (error.name !== 'AbortError') notify(`Export stopped: ${error.message}`); }
}
$('export-fountain').addEventListener('click', exportFountain);
$('save').addEventListener('click', saveToLibrary);
async function exportScreenplayPDF() {
  document.querySelector('.export-menu').open = false;
  try { const result = await exportPDF(history.current.document); closeMenu(); notify(result.emojiFallback.length ? 'PDF exported. Some emojis used bundled artwork because native artwork was unavailable.' : 'PDF exported.'); }
  catch (error) { notify(`PDF export stopped: ${error.message}`); }
}
$('export-pdf').addEventListener('click', exportScreenplayPDF);
$('export-pdf-copy').addEventListener('click', exportScreenplayPDF);
$('export-copy').addEventListener('click', exportFountain);
document.addEventListener('keydown', event => {
  if (!event.defaultPrevented && !event.isComposing && !document.querySelector('dialog[open]') && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault(); saveToLibrary();
  }
});
document.addEventListener('click', event => {
  const menu = document.querySelector('.export-menu'); if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  const menu = document.querySelector('.export-menu'); if (event.key === 'Escape' && menu.open) { menu.open = false; $('export').focus(); }
});
window.addEventListener('beforeunload', event => { if (!allowLeave && session?.dirty) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('resize', () => { clearTimeout(renderTimer); renderTimer = setTimeout(() => { if (history) render(Boolean(readSelection(root))); }, 100); });

// Read-only access for integration tests; writes still go through editing transactions.
window.scriptForge = Object.freeze({
  getDocument: () => structuredClone(history.current.document),
  getLastFountainExport: () => structuredClone(lastFountainExport),
  getSelection: () => readSelection(root) ?? structuredClone(currentSelection),
  getPages: () => structuredClone(pageLayout),
  getFileState: () => session ? { id: session.record.id, dirty: session.dirty, recoveryCurrent: session.recoveryCurrent, fileName: session.record.fileName, autoFile: session.autoFile, recovered: session.recovered, storageError: session.storageError?.message, fileError: session.fileError?.message } : null,
});

function closeMenu() { toolbarMenus.closeAll(); }
function updateFileState() {
  if (!session) return;
  if(session.generation>session.persistedGeneration)document.querySelector('.forge-sync-status')?.markPending?.();
  dirty = session.dirty;
  const status = $('save-state');
  status.textContent = session.storageError ? 'Save failed' : session.recovered ? 'Recovery mode'
    : session.recoveryCurrent ? 'Saved' : ioBusy || session.busy || session.writingRecovery ? 'Saving…' : 'Unsaved changes';
  status.title = isDesktop() ? 'Local screenplay library' : 'This browser’s screenplay library';
  $('save').disabled = ioBusy;
  const message = session.storageError ? 'Could not save: ' + session.storageError.message
    : session.fileError ? 'Linked file write failed: ' + session.fileError.message : session.record.migrationNotice;
  $('document-banner').hidden = !message;
  $('banner-message').textContent = message || '';
  $('open-migrated-original').hidden = !session.record.legacySource;
}
async function saveToLibrary() {
  if (!session || ioBusy) return;
  ioBusy = true;
  updateFileState();
  try { await session.flush();
    if (cloudOwner) void account.sync?.flush().catch(error => notify('Cloud sync failed: ' + error.message));
  }
  catch (error) { notify('Could not save: ' + error.message); }
  finally { ioBusy = false; updateFileState(); }
}
$('open-migrated-original').onclick = async () => {
  try {
    await session.flush();
    await writing.pause();
    const record = await openMigratedOriginal(session.record);
    allowLeave = true;
    location.href = './editor.html?id=' + encodeURIComponent(record.id);
  } catch (error) { notify(error.message); }
};
$('screenplay-settings').addEventListener('click', () => {
  if (!history || composition) return;
  void loadWriterProfile(); $('screenplay-settings-dialog').showModal();
});
async function loadWriterProfile() {
  const controls = ['author', 'address', 'phone', 'email'].map(field => $(`writer-${field}`));
  controls.push($('save-writer-profile'));
  for (const control of controls) control.disabled = true;
  try {
    const profile = await repository.getPreference('writerProfile', {});
    for (const field of ['author', 'address', 'phone', 'email']) $(`writer-${field}`).value = profile?.[field] ?? '';
    $('writer-profile-status').textContent = '';
  } catch (error) { $('writer-profile-status').textContent = `Could not load profile: ${error.message}`; }
  finally { for (const control of controls) control.disabled = false; }
}
$('save-writer-profile').addEventListener('click', async () => {
  try {
    const profile = Object.fromEntries(['author', 'address', 'phone', 'email'].map(field => [field, $(`writer-${field}`).value]));
    await repository.setPreference('writerProfile', profile); $('writer-profile-status').textContent = 'Writer Profile saved. New screenplays will use these defaults.';
  } catch (error) { $('writer-profile-status').textContent = `Profile was not saved: ${error.message}`; }
});
$('settings-done').addEventListener('click', () => { $('screenplay-settings-dialog').close(); if (history) restoreSelection(root, currentSelection); });
$('screenplay-settings-dialog').addEventListener('close', () => { if (history) restoreSelection(root, currentSelection); });
function changeSettings(command) {
  if (!history || composition) return;
  try {
    const state = history.apply(currentSelection, command);
    currentSelection = state.selection; dirty = true;
    session.changed(state.document, currentSelection); render(false);
    session.flush({ disk: false }).catch(error => notify(`Settings could not be saved: ${error.message}`));
  } catch (error) { notify(error.message); }
}
$('bold-scene-headings').addEventListener('change', event => changeSettings({ type: 'settings', changes: { boldSceneHeadings: event.target.checked } }));
$('scene-numbers').addEventListener('change', event => changeSettings({ type: 'settings', changes: { sceneNumbers: event.target.checked } }));
$('redo-scene-numbers').addEventListener('click', () => changeSettings({ type: 'renumber' }));
async function toLibrary() {
  try { await session?.flush(); await writing.pause(); allowLeave = true; location.href = './index.html'; }
  catch (error) { notify(`Your current text is still here. Save a copy before leaving: ${error.message}`); }
}
$('home').addEventListener('click', event => { event.preventDefault(); toLibrary(); });
$('open-file').addEventListener('click', async () => {
  if (ioBusy) return;
  ioBusy = true;
  try {
    const opened = await fileService.importCopy();
    await session?.flush();
    await writing.pause();
    const record = await importManagedFile(opened, cloudOwner?localRepository:repository);
    if(cloudOwner){location.href=`./editor.html?id=${encodeURIComponent(record.id)}`;return;}
    allowLeave = true;
    location.href = './editor.html?id=' + encodeURIComponent(record.id);
  } catch (error) { if (error.name !== 'AbortError') notify(error.message); }
  finally { ioBusy = false; updateFileState(); }
});
$('zoom').addEventListener('change', () => repository.setPreference('zoom', $('zoom').value).catch(error => notify(error.message)));
$('outline-toggle').addEventListener('click', () => repository.setPreference('outline', !$('outline').hidden).catch(error => notify(error.message)));
let leavingRecovery = false;
function savePendingRecovery() {
  // Explicit navigation already awaited its write. Do not enqueue fresh writes
  // as Safari freezes the departing page: they can block the next page's reads.
  if (!allowLeave && !leavingRecovery && session && !session.recoveryCurrent) {
    leavingRecovery = true;
    session.flush().catch(() => {}).finally(() => { leavingRecovery = false; });
  }
}
window.addEventListener('pageshow', event => { allowLeave = false; leavingRecovery = false; if(event.persisted && history) void writing.open(history.current.document,pageLayout.length); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') savePendingRecovery(); });
window.addEventListener('pagehide', savePendingRecovery);
window.addEventListener('pagehide', () => { session?.dispose(); clearTimeout(renderTimer); clearTimeout(noticeTimer); });

async function initialize() {
  await ensureScreenplayFonts();
  document.body.classList.add('loading-editor'); root.contentEditable = 'false';
  const params = new URLSearchParams(location.search);
  let record;
  try {
    const zoom = await repository.getPreference('zoom', 'fit');
    $('zoom').value = ['fit', '.75', '0.75', '0.9', '1', '1.25'].includes(zoom) ? zoom : 'fit';
    $('outline').hidden = phoneEditor() || !(await repository.getPreference('outline', window.innerWidth > 720));
    $('outline-toggle').setAttribute('aria-pressed', String(!$('outline').hidden));
  } catch { /* File saving still works if recovery storage is unavailable. */ }
  try {
    if (params.has('id')) {
      record = await repository.get(params.get('id'));
      if (record?.deletedAt) throw new Error('This screenplay was removed from the library. Undo the deletion on the homepage or reopen its Fountain file.');
      if (!record) throw new Error('This recent screenplay was not found. Return to the library to open its Fountain file.');
      validateDocument(record.recovery?.document);
      load(record.recovery.document, record); return;
    }
    if (!params.has('sample')) { record = await createDraft(repository); load(record.recovery.document, record); return; }
    const doc = parseFountain(demo, { title: 'The Last Signal' });
    record = draftRecord(doc);
    try { record = await repository.put(record); }
    catch (error) { load(doc, record); session.storageError = error; updateFileState(); return; }
    load(doc, record);
  } catch (error) {
    $('save-state').textContent = 'Storage unavailable'; notify(error.message); $('document-banner').hidden = false; $('banner-message').textContent = error.message;
    // Version storage can be opened even when the working document cannot load.
    if (params.has('id')) {
      if (!record?.deletedAt) {
        const recoveryRecord = record ?? { ...draftRecord(), id: params.get('id') };
        features.recover(recoveryRecord, async document => {
          if (record) await backups.captureDamaged(record);
          document.id = recoveryRecord.id;
          load(document, { ...recoveryRecord, recovery: { document, selection: null, dirty: true, at: Date.now() } });
          session.changed(document, currentSelection);
          try { await session.flush({ disk: false }); }
          catch (failure) { notify(`Backup opened, but the working library is unavailable: ${failure.message}. Export a Fountain copy to keep it outside this browser.`); }
        });
      }
    }
  }
}
const localVoices = setupVoiceLibrary({ onReturn: () => { if ($('screenplay-settings-dialog').open) $('voice-library').focus(); else if (history && !$('table-read-dialog').open) restoreSelection(root, currentSelection); } });
setupTableRead({ openVoiceLibrary: () => localVoices.open(), repository, getDocument: () => history?.current.document, onReturn: () => { if (history) restoreSelection(root, currentSelection); } });
features = setupEditorFeatures({ backups, root, repository, getDocument: () => history?.current.document,
  getSelection: () => currentSelection, apply: (command, selection) => apply(command, selection ?? currentSelection),
  restore: selection => restoreSelection(root, selection, { scroll: true }), notify });
window.scriptForgePrepareUpdate = async () => {
  if (!history || !session) throw new Error('Wait for the screenplay to finish opening.');
  if (composition || editingLocked || ioBusy) throw new Error('Finish the current edit or file operation before updating.');
  editingLocked = true; root.contentEditable = 'false';
  const fields = [...document.querySelectorAll('[data-title-field]')], states = fields.map(field => field.readOnly);
  fields.forEach(field => { field.readOnly = true; });
  const release = () => { editingLocked = false; root.contentEditable = 'true'; fields.forEach((field,index) => { field.readOnly = states[index]; }); };
  try { await flushForUpdate({session,repository,backups}); return release; }
  catch(error) { release(); throw error; }
};
window.scriptForgeBeforeClose = async () => { await session?.flush(); await backups.queue; await writing.pause(); };
await initialize();

setupCharacterRename({ launcher: $('rename-character'), getDocument: () => composition ? null : history?.current.document, onReturn: () => { if (history) restoreSelection(root, currentSelection); }, onRename: async command => {
  if (!history || composition || command.signature !== JSON.stringify(history.current.document)) throw new Error('The screenplay changed. Review the rename again.');
  // Validate before persisting voice aliases; apply is one ordinary model transaction.
  renameCharacter(history.current.document, currentSelection, command);
  await features.beforeChange(command, currentSelection);
  await carryCharacterVoice(repository, history.current.document.id, command.from, command.to);
  if (command.signature !== JSON.stringify(history.current.document)) throw new Error('The screenplay changed. Review the rename again.');
  const state = history.apply(currentSelection, command);
  currentSelection = state.selection; dirty = true; session.changed(state.document, currentSelection); render(false);
  notify(`Renamed ${command.from} to ${command.to}. Undo restores the complete rename.`);
} });

setupCloudEditor({getDocument:()=>history.current.document,getSession:()=>session,flushLocal:()=>session.flush({disk:false})});
const publishButton=document.createElement('button');publishButton.id='publish-screenplay';publishButton.textContent='Publish';
const publishDivider=document.createElement('hr');document.querySelector('.export-options').append(publishDivider,publishButton);
publishButton.addEventListener('click',()=>{document.querySelector('.export-menu').open=false;publishingDialog(()=>history.current.document).catch(error=>notify(error.message));});

setupMobileEditor({root,getSelection:()=>currentSelection,restore:(selection,options)=>{if(history&&!composition&&!pendingNative)restoreSelection(root,selection,options);}});
