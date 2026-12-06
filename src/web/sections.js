window.createSectionExtras=({$,state,node,rpc,safe,confirmAction,refreshLibrary,savePreferences})=>{
  const labels={reading:'阅读',writing:'写作'};
  const field=node('fieldset','section-editor');field.append(node('legend','','词条分区'));
  const checks={};
  for(const [key,label] of Object.entries(labels)){
    const wrap=node('label'),check=node('input');check.type='checkbox';check.id='edit-section-'+key;
    check.addEventListener('change',()=>state.draftVersion++);wrap.append(check,node('span','',label));field.append(wrap);checks[key]=check;
  }
  field.append(node('p','muted small','不勾选为未分区，可同时选择阅读和写作。'));
  document.querySelector('.editor-grid').after(field);
  const toolbar=node('div','section-toolbar');
  function select(id,title,options){
    const label=node('label','section-select',title),input=node('select');input.id=id;
    for(const [key,text] of options){const option=node('option','',text);option.value=key;input.append(option);}
    label.append(input);toolbar.append(label);return input;
  }
  const section=select('section-filter','分区',[['all','全部分区'],['unassigned','未分区'],['reading','阅读区'],['writing','写作区'],['both','阅读＋写作']]);
  const kind=select('kind-filter','词条类型',[['all','单词和词组'],['word','仅单词'],['phrase','仅词组']]);
  kind.title='按英文空格区分词组，连字符词视为单词。';
  for(const [key,input] of [['section',section],['kind',kind]])input.addEventListener('change',safe(async()=>{await savePreferences({[key]:input.value});await refreshLibrary();}));
  const target=select('batch-section','批量设置为',[['unassigned','未分区'],['reading','阅读区'],['writing','写作区'],['both','阅读＋写作']]);
  const apply=node('button','','设置当前结果分区');apply.id='batch-sections';toolbar.append(apply);
  apply.addEventListener('click',safe(async()=>{
    const ids=state.words.map(w=>w.id),value=target.value;
    if(!ids.length)return;
    const name=target.selectedOptions[0].textContent;
    if(!await confirmAction('批量设置分区','将当前筛选结果的 '+ids.length+' 个词条分区统一设为“'+name+'”？原分区将被替换，学习记录保留。'))return;
    await rpc('set_sections',{ids,sections:value==='both'?['reading','writing']:value==='unassigned'?[]:[value]});
    await refreshLibrary();
  }));
  document.querySelector('.library-toolbar').before(toolbar);
  function caption(w){return (w.sections||[]).map(s=>labels[s]).join('＋')||'未分区';}
  return {
    read:()=>Object.keys(checks).filter(key=>checks[key].checked),
    draft:word=>{for(const key of Object.keys(checks))checks[key].checked=(word.sections||[]).includes(key);},
    render:()=>{section.value=state.prefs.section||'all';kind.value=state.prefs.kind||'all';apply.disabled=!state.words.length;},
    decorate:(card,w)=>{const mark=node('span','section-mark',caption(w)+' · '+(/\s/.test(w.word.trim())?'词组':'单词'));card.append(mark);},
    caption
  };
};
