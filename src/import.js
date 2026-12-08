import * as XLSX from '@e965/xlsx'
import Papa from 'papaparse'
import {amount,by,uid,up,months,pad,total,stat,totals,breakdown,setPlan,spreadsheetRows,autoMatch,cat,check,live,addDays,today} from './engine.js'
import {digest} from './crypto.js'
const norm=v=>String(v??'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')
export function parseDate(v){
 if(typeof v==='number'){
 const dt=XLSX.SSF.parse_date_code(v)
 if(!dt)throw Error('Неверная дата')
 v=dt.y+'-'+pad(dt.m)+'-'+pad(dt.d)+' '+[dt.H,dt.M,dt.S].map(pad).join(':')
 }
 const match=String(v).trim().match(/^(\d{1,4})[-./](\d{1,2})[-./](\d{1,4})(?:[ T](\d{1,2}):(\d\d)(?::(\d\d))?)?$/)
 if(!match)throw Error('Не удалось прочитать дату')
 let [,a,b,c,h,i,s]=match;if(a.length!==4)[a,c]=[c,a]
 const date=a+'-'+pad(b)+'-'+pad(c)
 if(date<'2026-01-01'||addDays(date,0)!==date||+h>23||+i>59||+s>59)throw Error('Дата вне периода учёта')
 return {date,time:h?[pad(h),i,s||'00'].join(':'):''}
}
const headers={date:['дата операции','дата','date','дата и время'],value:['сумма в валюте счёта','сумма в валюте счета','сумма операции','сумма','amount'],title:['описание','получатель','назначение платежа','назначение','description','merchant'],comment:['сообщение','комментарий'],status:['статус','status'],category:['категория по-умолчанию','категория','категория банка'],currency:['валюта счёта','валюта счета','валюта','валюта операции','currency'],reference:['номер операции','идентификатор операции','id операции','transaction id','id'],mcc:['mcc']}
export const columnLabels={date:'Дата',value:'Сумма со знаком',title:'Получатель или описание',comment:'Комментарий',status:'Статус',category:'Категория банка',currency:'Валюта счёта',reference:'ID банка',mcc:'MCC'}
function mapping(row){return Object.fromEntries(Object.entries(headers).map(([key,v])=>[key,v.map(h=>row.map(norm).indexOf(h)).find(x=>x>=0)??-1]))}
function sheet(w,n){return XLSX.utils.sheet_to_json(w.Sheets[n],{header:1,blankrows:true,defval:'',raw:true})}
export function workbook(buf,file){
 if(buf.byteLength>12582912)throw Error('Файл больше 12 МБ. Разделите его по месяцам.')
 let rows
 if(/\.csv$/i.test(file)){
 let str;try{str=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch{str=new TextDecoder('windows-1251').decode(buf)}
 const out=Papa.parse(str,{skipEmptyLines:'greedy',delimitersToGuess:[';',',','\t','|']})
 if(out.errors.some(e=>e.type==='Quotes'))throw Error('Проверьте кавычки CSV')
 rows=out.data
 }else if(/\.xlsx?$/i.test(file)){
 let book=XLSX.read(buf,{type:'array',cellFormula:false,cellHTML:false,sheetRows:50002})
 if(book.Sheets['Операции 2026']&&book.Sheets['Бюджет'])return dashboard(book)
 rows=sheet(book,book.SheetNames[0])
 }else throw Error('Нужен CSV, XLS или XLSX')
 const header=Math.max(0,rows.slice(0,20).findIndex(r=>mapping(r).date>=0&&mapping(r).value>=0))
 if(rows.length<2||rows.length>50001)throw Error('В выписке должно быть от 1 до 50 000 операций')
 return {headers:rows[header],map:mapping(rows[header]),body:rows.slice(header+1).filter(r=>r.some(x=>String(x).trim()))}
}
export function parseRows(x,map=x.map){
 if(x.rows)return x.rows
 if(['date','value','title'].some(k=>map[k]<0))throw Error('Сопоставьте дату, сумму и описание')
 return x.body.map((r,i)=>{
 const at=k=>r[map[k]]??''
 try{
 const value=amount(at('value')),status=String(at('status')).trim(),currency=String(at('currency')||'RUB').toUpperCase().replace('RUR','RUB')
 return {...parseDate(at('date')),value,title:String(at('title')||'Без описания').trim(),comment:String(at('comment')),status,currency,bankCat:String(at('category')),reference:String(at('reference')),mcc:String(at('mcc'))}
 }catch(e){throw Error('Строка '+(i+2)+'. '+e.message)}
 })
}
export function dashboard(book){
 const budget=sheet(book,'Бюджет'),opl=sheet(book,'Операции 2026'),calendar=book.Sheets['Календарь']?sheet(book,'Календарь').slice(1):[]
 const catMap=Object.fromEntries(Object.entries(spreadsheetRows).map(([i,n])=>[n,'c'+i]))
 const rows=opl.slice(1).filter(r=>r[0]).map(r=>{
 const original=String(r[8]),value=amount(r[6]),category=catMap[original]||'',excluded=original.startsWith('Исключено')
 const kind=excluded?'external':category==='c6'?'salary':category==='c7'?'other':!category||category==='c44'?'unknown':category==='c9'?'loan':value>0?'refund':'out'
 if(!excluded&&!category)throw Error('Новая категория Excel. Уточните сопоставление для «'+original+'»')
 const counted=amount(r[9]);if(counted!==(excluded?0:kind==='salary'||kind==='other'?value:-value))throw Error('Проверьте сумму в Excel '+r[11])
 return {...parseDate(r[0]),value,title:String(r[3]),comment:String(r[4]),status:r[5],bankCat:r[2],sourceName:r[7],original,category,kind,historical:true,currency:'RUB',reference:'',excelId:String(r[11]),note:r[10]||''}
 })
 let plans=[],diffs=[],cells=[]
 for(let [j,m] of months(2027).entries()){
 const values={}
 for(let [n,title] of Object.entries(spreadsheetRows)){
 const r=budget[+n-1]
 if(r[0]!==title)throw Error('Изменилась структура строки '+n+' в бюджете')
 let v=r[2+3*j];if(v!==''&&v!=null)values['c'+n]=amount(v)
 if(j<11){
 let month='2026-'+pad(j+1)
 let actual=total(rows.filter(t=>t.date.startsWith(month)&&t.category==='c'+n),t=>+n<=7?t.value:-t.value),expected=amount(r[1+3*j])
 cells.push({month,title,expected,actual});if(actual!==expected)diffs.push(cells.at(-1))
 }}
 plans.push({id:m,values})
 }
 return {rows,plans,calendar,diffs,cells}
}
export const fingerprint=t=>JSON.stringify([t.date,t.time||'',t.value,norm(t.title),norm(t.comment),t.currency||'RUB',norm(t.status||'ок')])
export function testRule(r,t){
 return (!r.account||r.account===t.account)&&(!r.direction||r.direction===(t.value>0?'in':'out'))&&(!r.vendor||norm(t.title)===norm(r.vendor))&&(!r.contains||norm(t.title+' '+(t.comment||'')).includes(norm(r.contains)))&&(!r.mcc||t.mcc===r.mcc)&&(r.min==null||Math.abs(t.value)>=r.min)&&(r.max==null||Math.abs(t.value)<=r.max)
}
export function classify(d,t){
 if(t.manual)return {kind:t.kind,cat:t.cat,review:false}
 if(t.status&&!/^(ок|ok|выполнено|успешно|success|completed)$/i.test(t.status))return {kind:'external',cat:'',review:t.status!=='Ошибка'}
 if(t.historical)return {kind:t.kind,cat:t.category,review:t.kind==='unknown'}
 let hits=d.rules.filter(r=>testRule(r,t)&&!r.disabled)
 if(hits.length===1)return {kind:hits[0].kind,cat:hits[0].cat,review:false,rule:hits[0].id}
 if(hits.length>1)return {kind:'unknown',cat:'',review:true,why:'Конфликт правил'}
 let z=norm(t.title+' '+t.bankCat)
 if(z.includes('между своими счетами'))return {cat:'',kind:'move',review:false}
 let candidate=[[/яндекс.*ед[аы]|доставк[аи] еды/,'c19_0'],[/яндекс.*(заправ|топлив)|азс|бензин/,'c30_0'],[/такси|taxi/,'c30_1'],[/яндекс.*маркет/,'c23'],[/яндекс/,'c30'],[/супермаркет|продукты/,'c17'],[/кафе|ресторан/,'c19'],[/аптек/,'c21'],[/рсхб|ипотек/,'c9_0'],[/жкх/,'c10']].find(q=>q[0].test(z))
 return {kind:'unknown',cat:'c44',suggest:t.value<0?candidate?.[1]:'',review:true}
}
export function prepare(d,original,account,hash){
 if(!by(d.accounts,account))throw Error('Укажите счёт')
 const known=new Map(),ids=new Map(),used=new Map(),localIds=new Set(),repeated=d.imports.some(x=>x.hash===hash&&x.account===account&&!x.undone)
 for(let b of d.bank.filter(x=>x.account===account)){
 let fp=fingerprint(b);known.set(fp,(known.get(fp)||0)+1);if(b.reference)ids.set(b.reference,fp)
 }
 const rows=original.map(t=>{
 if(t.currency!==by(d.accounts,account).currency)throw Error('Валюта выписки отличается от валюты счёта')
 const fp=fingerprint(t),n=(used.get(fp)||0)+1;used.set(fp,n)
 const match=d.transactions.find(x=>x.account===account&&!x.bank&&x.date===t.date&&x.value===t.value&&live(x))
 let dup=repeated||(t.reference?ids.get(t.reference)===fp:(known.get(fp)||0)>=n)
 let unsure=!dup&&(match||t.reference&&(ids.has(t.reference)||localIds.has(t.reference))||(!t.reference&&n>1&&!t.historical))
 if(t.reference)localIds.add(t.reference)
 const large=!dup&&Math.abs(t.value)>=1000000&&t.status!=='Ошибка'
 return {...t,...classify(d,{...t,account}),id:uid(),account,raw:t,dup,large,conflict:Boolean(unsure),match:match?.id,decision:dup?'skip':unsure?'':'add'}
 })
 return {rows,account,hash,repeated}
}
export function commitImport(d,x,verified){
 if(x.diffs?.length)throw Error('Расхождение итогов с Excel')
 if(x.rows.some(t=>!t.decision))throw Error('Примите решение по совпадениям')
 if(x.rows.some(t=>t.large&&t.decision!=='skip')&&!verified)throw Error('Сначала проверьте крупные операции')
 if(x.rows.every(t=>t.decision==='skip'))throw Error('Новых операций нет')
 if(d.imports.some(i=>i.hash===x.hash&&i.account===x.account&&!i.undone))throw Error('Файл уже загружен')
 const batch=uid(),ts=[],linked=[],previous=[]
 for(let t of x.rows){
 if(t.decision==='skip')continue
 const bank=uid()
 d.bank.push({...t.raw,account:x.account,id:bank,batch})
 if(t.decision==='link'){
 let m=by(d.transactions,t.match)
 if(!m||m.bank||m.value!==t.value||m.account!==x.account)throw Error('Проверьте ручное совпадение')
 linked.push(m.id);m.bank=bank;continue
 }
 let {raw,dup,decision,large,conflict,match,...item}=t
 ts.push({...item,bank,batch,entered:new Date().toISOString()})
 }
 d.transactions.push(...ts)
 if(x.plans)for(let p of x.plans){
 const old=by(d.budgets,p.id)
 previous.push({id:p.id,old:old||null,values:p.values})
 setPlan(d,p.id,p.values,'Дашборд Excel')
 }
 if(x.calendar)for(let [i,[title,mo,value]] of x.calendar.entries()){
 const n='Янв Фев Мар Апр Май Июн Июл Авг Сен Окт Ноя Дек'.split(' ').indexOf(mo)
 if(n<0||!value)continue
 let day=String(title).match(/^(\d\d)\.\d\d/),date='2027-'+pad(n+1)+(day?'-'+day[1]:'')
 let cat=i<2?'c11_5':i===2?'c12':i===3?'c13':i<7?'c31':title==='Дни рождения коллег'?'c35':'c34'
 if(!d.events.some(e=>e.date===date&&e.title===title))d.events.push({id:uid(),batch,date,title:String(title).replace(/^\d\d\.\d\d — /,''),amount:amount(value),cat,repeat:'none',source:'Excel'})
 }
 d.imports.push({id:batch,at:new Date().toISOString(),hash:x.hash,account:x.account,linked,previous,count:ts.length,skipped:x.rows.filter(t=>t.decision==='skip').length,large:x.rows.filter(t=>t.large).length,pending:ts.filter(t=>t.review).length})
 autoMatch(d,ts);return check(d)
}
export function undoImport(d,id){
 let i=by(d.imports,id);if(!i||i.undone)throw Error('Импорт уже отменён')
 if(i.previous.some(p=>JSON.stringify(by(d.budgets,p.id)?.values)!==JSON.stringify(p.values))||d.transactions.some(t=>t.batch===id&&t.manual)||d.events.some(e=>e.batch===id&&e.edited))throw Error('После загрузки были правки. Используйте проверенную копию.')
 const ids=new Set(d.transactions.filter(t=>t.batch===id).map(t=>t.id))
 if(d.matches.some(x=>ids.has(x.tx)&&!x.auto||d.events.some(e=>e.batch===id&&x.event.startsWith(e.id+'@'))))throw Error('Сначала отвяжите платежи')
 d.matches=d.matches.filter(x=>!ids.has(x.tx));d.splits=d.splits.filter(x=>!ids.has(x.tx))
 for(let k of ['bank','transactions','events'])d[k]=d[k].filter(x=>x.batch!==id)
 for(let m of i.linked)delete by(d.transactions,m).bank
 for(let p of i.previous){d.budgets=d.budgets.filter(b=>b.id!==p.id);if(p.old)d.budgets.push(p.old)}
 i.undone=true;check(d)
}
export function excel(rows){
 let w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet(rows),'Финансы')
 return XLSX.write(w,{type:'array',bookType:'xlsx',compression:true})
}
export function csv(rows){return '\ufeff'+Papa.unparse(rows,{delimiter:';',escapeFormulae:true})}

