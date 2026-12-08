import {buckets} from './config.js'
export const uid=()=>crypto.randomUUID(), total=(a,fn=x=>x)=>a.reduce((s,x)=>s+fn(x),0)
export const pad=x=>String(x).padStart(2,'0'), today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date()), addDays=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10)
export const shift=(m,n)=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5,7)-1+n,1)).toISOString().slice(0,7)
export const months=y=>Array.from({length:12},(_,i)=>y+'-'+pad(i+1)), last=m=>addDays(shift(m,1)+'-01',-1)
export function amount(v){
 if(typeof v==='number')v=v.toFixed(2)
 let s=String(v??'').replace(/[\s₽]/g,'').replace(',','.').replace('−','-')
 if(!/^[+-]?\d{1,12}(\.\d{1,2})?$/.test(s))throw Error('Введите сумму с точностью до копейки')
 let [a,b='']=s.replace(/^[+-]/,'').split('.')
 return (s.startsWith('-')?-1:1)*(Number(a)*100+Number(b.padEnd(2,'0')))
}
export const rub=n=>n==null?'':(n/100).toFixed(2).replace(/\.00$/,'')
export const groups=['Доходы','Обязательные расходы','На жизнь','Автомобиль и такси','Праздники','Крупные и разовые расходы','Накопления','Долги и переводы','На проверке']
export const spreadsheetRows={6:'Зарплата',7:'Дополнительные доходы',9:'Кредиты',10:'ЖКХ',11:'Связь и подписки',12:'Налоги',13:'Страхование дома',14:'Прочие обязательные',15:'Долг за свесы',17:'Продукты',18:'Питание на работе',19:'Кафе и рестораны',20:'Переводы супруге',21:'Здоровье',22:'Одежда и обувь',23:'Бытовые расходы',24:'Красота и уход',25:'Хобби и досуг',26:'Детские товары и животные',27:'Прочие личные расходы',28:'Компенсации покупок',30:'Топливо и такси',31:'ТО и страховки авто',32:'Прочие расходы авто',34:'Семейные праздники',35:'Дни рождения коллег',36:'Прочие праздники',38:'Ремонт квартиры',39:'Строительство дома',40:'Отпуск',41:'Разовые покупки',42:'Разовые подарки и сборы',44:'Неопределённые переводы'}
export const children={9:'Ипотека|Автокредит',11:'Мобильная связь|Pandora|ChatGPT|Иви|Букмейт|Интернет и VPN',19:'Доставка еды',27:'Гаджеты и техника',30:'Бензин|Такси',31:'ТО автомобиля|Замена масла|КАСКО и ОСАГО',32:'Ремонт автомобиля|Мойка и уход|Штрафы|Платные дороги',34:'Подарки|Цветы',38:'Полы|Стены|Двери|Другие ремонтные работы',39:'Забор|Крыша|Коммуникации|Другие строительные работы'}
export const flex=['c18','c19','c19_0','c25','c36']
export const defaults={save:20,extra:80,warning:90,burden:40,ceiling:100,cushion:1,late:0,min:null,mid:null,max:null,pay:12,advance:27}
export const kindNames={out:'Расход',salary:'Зарплата или аванс',other:'Другой доход',move:'Свои счета',refund:'Возврат покупки',save:'В накопления',unsave:'Из накоплений',card:'Погашение кредитки',loan:'Платёж по кредиту',principal:'Возврат долга',borrow:'Получен заём',lend:'Выдан заём',collect:'Возврат займа',interest:'Проценты и кешбэк',exchange:'Обмен валюты',cash:'Снятие наличных',external:'Вне бюджета',unknown:'На проверке'}
export function blank(){
 const d=Object.fromEntries(buckets.map(k=>[k,[]]))
 for(let [n,name] of Object.entries(spreadsheetRows)){
 let group=[7,15,28,32,36,42].findIndex(i=>+n<=i)
 d.categories.push({id:'c'+n,name,group:group<0?8:group})
 ;(children[n]||'').split('|').filter(Boolean).forEach((s,i)=>d.categories.push({id:'c'+n+'_'+i,name:s,parent:'c'+n,group}))
 }
 for(let [group,str] of [[6,'Подушка безопасности|Пенсионные накопления|Финансовые цели|Нераспределённые накопления'],[7,'Погашение кредитной карты|Возврат беспроцентных долгов|Досрочное погашение кредитов|Выдача денег в долг|Возврат выданных долгов']])str.split('|').forEach((name,i)=>d.categories.push({id:'x'+group+'_'+i,name,group}))
 d.preferences=[{id:'main',theme:'auto',accent:'#16865c',home:'home',density:'normal',alert:true,notifyBackup:true,notifyBudget:true,notifyEvents:true,format:1}]
 d.strategies=[{id:uid(),period:'2026-01',...defaults}]
 return d
}
export const by=(xs,id)=>xs.find(x=>x.id===id)
export const pref=d=>d.preferences[0], cat=(d,id)=>by(d.categories,id), name=(d,id)=>cat(d,id)?.name||'Без категории'
export function strat(d,m){return [...d.strategies].filter(x=>x.period<=m).sort((a,b)=>a.period.localeCompare(b.period)).at(-1)||defaults}
export function up(xs,x){let i=xs.findIndex(y=>y.id===x.id); if(i<0)xs.push(x);else xs[i]=x}
export function family(d,id){let arr=[id];for(let v of arr){for(let c of d.categories)if(c.parent===v&&!arr.includes(c.id))arr.push(c.id)}return arr}
export const stat=(d,m)=>d.transactions.filter(t=>t.date.startsWith(m)&&!t.void), live=t=>!t.void&&t.status!=='Ошибка'
export const spend=t=>['out','refund','loan'].includes(t.kind)&&live(t)?-t.value:0
export function totals(ts){
 let a=ts.filter(live), salary=total(a,x=>x.kind==='salary'?x.value:0), income=salary+total(a,x=>x.kind==='other'?x.value:0), costs=total(a,spend), saved=total(a,x=>['save','unsave'].includes(x.kind)?-x.value:0), pending=a.filter(x=>x.kind==='unknown'||x.review), netFlow=total(a,x=>x.to?0:x.value)
 return {count:a.length,income,salary,costs,saved,result:income-costs,netFlow,pending,ratio:salary>0?saved/salary*100:null,unsure:total(pending,x=>Math.abs(x.value))}
}
export function breakdown(d,ts){
 let out={},parts=new Map()
 for(let p of d.splits){if(!parts.has(p.tx))parts.set(p.tx,[]);parts.get(p.tx).push(p)}
 for(let t of ts.filter(live)){
 if(parts.has(t.id)){for(let s of parts.get(t.id))out[s.cat]=(out[s.cat]||0)+s.amount;continue}
 const v=['salary','other'].includes(t.kind)?t.value:['unknown','principal','card','save','unsave'].includes(t.kind)?-t.value:spend(t)
 if(t.cat)out[t.cat]=(out[t.cat]||0)+v
 }return out
}
export const groupTotal=(d,obj,g)=>total(d.categories.filter(c=>c.group===g),c=>obj[c.id]||0)
export const budgetTotal=(d,obj)=>total([1,2,3,4,5],g=>groupTotal(d,obj,g))
export const plan=(d,m,limits=false)=>(limits?by(d.limits,m):by(d.budgets,m))?.values||{}
export function setPlan(d,m,values,reason='Правка'){
 let prev=by(d.budgets,m)
 d.revisions.push({id:uid(),month:m,at:new Date().toISOString(),before:prev?.values||{},after:values,reason})
 up(d.budgets,{id:m,initial:prev?.initial||{...values},values:{...values}})
}
export function balance(d,a){
 const last=d.balances.filter(b=>b.account===a.id).at(-1)
 if(!last)return null
 return last.value+total(d.transactions.filter(x=>live(x)&&!x.historical&&(x.date>last.date||x.date===last.date&&x.entered>last.at)),t=>(t.account===a.id?t.value:0)+(t.to===a.id?(t.toValue??-t.value):0))
}
export function funds(d){
 let available=d.accounts.filter(a=>a.include&&a.type!=='Кредитная'&&a.currency==='RUB'), saved=d.accounts.filter(a=>a.saving&&a.currency==='RUB')
 function sum(list){return !list.length||list.some(a=>balance(d,a)==null)?null:total(list,a=>balance(d,a))}
 const free=sum(available), cash=sum(saved),protectedSum=total(d.reserves.filter(x=>!x.closed&&available.some(a=>a.id===x.account)),x=>x.amount),assigned=total(d.allocations,x=>x.amount)
 return {free:free==null?null:free-protectedSum,cash,protectedSum,assigned,unassigned:(cash||0)-assigned-total(d.reserves.filter(x=>!x.closed&&saved.some(a=>a.id===x.account)),x=>x.amount)}
}
export function allocate(d,goal,amount){if(!by(d.goals,goal)||!amount||amount>funds(d).unassigned||amount+goalSum(d,goal)<0)throw Error('Сумма превышает доступный остаток');d.allocations.push({id:uid(),date:today(),goal,amount})}
export const goalSum=(d,id)=>total(d.allocations.filter(a=>a.goal===id),a=>a.amount)
export function debtLeft(d,b){return b.balance-total(d.transactions.filter(t=>live(t)&&!t.historical&&t.debt===b.id),t=>t.kind==='loan'?(t.principal||0):['card','principal','collect'].includes(t.kind)?Math.abs(t.value):['borrow','lend'].includes(t.kind)?-Math.abs(t.value):0)}
export function events(d,m){
 const list=[]
 for(let e of d.events){
 const mo=e.date.slice(0,7)
 if(m<mo||e.until&&e.until.slice(0,7)<m)continue
 if(m!==mo&&e.repeat!=='month'&&!(e.repeat==='year'&&m.slice(5)===mo.slice(5)))continue
 let dd=e.date.slice(8),date=dd?m+'-'+pad(Math.min(+dd,+last(m).slice(-2))):m, key=e.id+'@'+m
 let matches=d.matches.filter(a=>a.event===key),paid=total(matches,x=>Math.abs(by(d.transactions,x.tx)?.value||0)),status=e.states?.[m]||'План'
 if(status==='Отменено')continue
 let due=['Оплачено','Перенесено'].includes(status)?0:Math.max(0,e.amount-paid)
 if(!due&&paid)status='Оплачено';else if(paid&&due)status='Частично';else if(status==='План'&&date.length===10&&date<today())status='Проверить'
 list.push({...e,key,date,paid,status,due})
 }return list.sort((a,b)=>a.date.localeCompare(b.date))
}
export function autoMatch(d,ts){
 let used=new Set(d.matches.map(x=>x.tx))
 for(let t of ts){
 if(used.has(t.id)||!live(t)||!t.cat||t.review||t.historical)continue
 let matches=events(d,t.date.slice(0,7)).filter(e=>e.date===t.date&&e.cat===t.cat&&e.due===Math.abs(t.value)&&Boolean(e.income)===(t.value>0))
 if(matches.length===1&&d.transactions.filter(a=>live(a)&&!used.has(a.id)&&a.cat===t.cat&&a.value===t.value&&a.date===t.date).length===1){d.matches.push({id:uid(),tx:t.id,event:matches[0].key,auto:true});used.add(t.id)}
 }}
export function horizon(d,now=today()){
 const m=now.slice(0,7),pay=pad(strat(d,m).pay),end=(+now.slice(-2)<+pay?m:shift(m,1))+'-'+pay
 const list=[...events(d,m),...events(d,shift(m,1))].filter(e=>e.due&&e.date<end&&(e.date.length===7||e.date>=now||e.status==='Просрочено'||e.status==='Проверить'||e.status==='Частично'))
 const f=funds(d),reserve=e=>total(d.reserves.filter(r=>!r.closed&&r.event===e.key),r=>r.amount)
 const due=total(list.filter(e=>!e.income&&e.date.length===10),e=>Math.max(0,e.due-reserve(e)))
 let free=f.free==null?null:f.free-due
 return {end,list,free,due,daily:free==null?null:Math.floor(free/Math.max(1,(Date.parse(end)-Date.parse(now))/86400000)),uncertain:list.some(e=>e.date.length<10||e.status==='Проверить')}
}
export function salary(d,m,input={}){
 let p=strat(d,m),base={...plan(d,m)},fact=breakdown(d,stat(d,m)),ev={},floors={},budget={},limit=input.adjust||{},income=input.income??0
 for(let e of events(d,m))if(!e.income&&e.cat&&e.status!=='Перенесено')ev[e.cat]=(ev[e.cat]||0)+e.due
 for(let c of d.categories.filter(c=>c.group>0&&c.group<=7&&c.group!==6)){
 let id=c.id;floors[id]=Math.max(0,fact[id]||0)+(ev[id]||0)
 budget[id]=Math.max(base[id]||0,floors[id])
 }
 // An umbrella budget already contains spending and scheduled payments in its children.
 for(let c of d.categories.filter(c=>Object.hasOwn(budget,c.id)&&base[c.id]>0)){
 let sub=family(d,c.id).slice(1);budget[c.id]=Math.max(floors[c.id],base[c.id]-total(sub,k=>Math.max(0,(budget[k]||0)-(base[k]||0))))
 }
 for(let id of flex){floors[id]=Math.max(floors[id]||0,input.minima?.[id]||0);budget[id]=Math.max(floors[id],Math.min(limit[id]??budget[id]??0,input.maxima?.[id]??Infinity))}
 const original=total(Object.values(budget)),save=input.target??Math.round(income*(input.percent??p.save)/100),need=Math.max(0,save+original-income)
 let remain=need
 if(!input.manual)for(let id of flex){let cut=Math.min(budget[id]-floors[id],remain);budget[id]-=cut;remain-=cut}
 const costs=total(Object.values(budget)),extra=Math.max(0,income-(p.mid??income))
 return {income,save,need,cut:need-remain,remain,costs,free:income-costs-save,budget,floors,extra,bonus:Math.round(extra*p.extra/100),mandatory:groupTotal(d,budget,1)+groupTotal(d,budget,7),regular:total([2,3,4],g=>groupTotal(d,budget,g)),once:groupTotal(d,budget,5)}
}
export function pension(age,retire,each,rate,inflation){
 let months=Math.round((retire-age)*12),r=(1+rate/100)**(1/12)-1
 if(months<1||months>1200||rate<=-100||inflation<=-100||each<0)throw Error('Проверьте параметры')
 let capital=Math.round(each*(r===0?months:Math.expm1(months*Math.log1p(r))/r))
 return {capital,paid:months*each,interest:capital-each*months,real:Math.round(capital/(1+inflation/100)**(months/12))}
}
export function amortize(debt,once=0,extra=0,lower=false){
 let {balance:b,rate,payment:p}=debt
 if(rate==null||!p||b<=0||once<0||once>b||extra<0||rate<0)return null
 let r=rate/1200
 if(p<=Math.round(b*r))return null
 const term=Math.ceil(r?-Math.log(1-b*r/p)/Math.log1p(r):b/p)
 b-=once;if(lower)p=Math.ceil(r?b*r/(1-(1+r)**(-term)):b/term)
 const rows=[];while(b>0&&rows.length<1200){let interest=Math.round(b*r),principal=Math.min(b,p+extra-interest);if(principal<=0)return null;b-=principal;rows.push({interest,principal,payment:interest+principal,balance:b})}
 return b?null:{rows,months:rows.length,payment:p+extra,interest:total(rows,x=>x.interest)}
}
export function check(d){
 for(let k of buckets){if(!Array.isArray(d[k])||d[k].length>100000||new Set(d[k].map(x=>x.id)).size!==d[k].length||d[k].some(x=>!x||typeof x.id!=='string'||!/^[a-zA-Z0-9_@.-]{1,100}$/.test(x.id)||['__proto__','constructor','prototype'].includes(x.id)))throw Error('Повреждена коллекция '+k)}
 if(d.preferences.length!==1||pref(d).format!==1||!d.strategies.length)throw Error('Несовместимая версия')
 const ids=xs=>new Set(xs.map(a=>a.id)),txs=ids(d.transactions),accounts=ids(d.accounts),cats=ids(d.categories),banks=ids(d.bank),debts=ids(d.debts),goals=ids(d.goals)
 let sums={};for(let s of d.splits){if(!txs.has(s.tx)||!cats.has(s.cat)||!Number.isSafeInteger(s.amount)||s.amount<=0)throw Error('Проверьте части операции');sums[s.tx]=(sums[s.tx]||0)+s.amount}
 for(let t of d.transactions){
 if(!Number.isSafeInteger(t.value)||!accounts.has(t.account)||t.to&&(!accounts.has(t.to)||t.to===t.account)||t.cat&&!cats.has(t.cat)||t.bank&&!banks.has(t.bank)||t.debt&&!debts.has(t.debt)||!Object.hasOwn(kindNames,t.kind)||!/^\d{4}-\d\d-\d\d$/.test(t.date)||addDays(t.date,0)!==t.date)throw Error('Проверьте дату, сумму, счёт и категорию операции')
 if(sums[t.id]!=null&&(sums[t.id]!==-t.value||t.kind!=='out'))throw Error('Сумма частей должна совпадать с расходом')
 if(t.principal!=null&&(t.principal<0||t.principal>Math.abs(t.value)))throw Error('Основной долг не может превышать платёж')
 }
 for(let b of [...d.budgets,...d.limits])if(Object.entries(b.values).some(([k,v])=>!cats.has(k)||!Number.isSafeInteger(v)))throw Error('Проверьте бюджет')
 if(d.matches.some(x=>!txs.has(x.tx))||new Set(d.matches.map(x=>x.tx)).size!==d.matches.length)throw Error('Платёж уже связан с событием')
 if(d.allocations.some(a=>!goals.has(a.goal)||!Number.isSafeInteger(a.amount))||d.goals.some(a=>goalSum(d,a.id)<0))throw Error('Ошибка распределения')
 if(d.balances.some(x=>!accounts.has(x.account)||!Number.isSafeInteger(x.value)))throw Error('Проверьте остатки')
 return d
}
export const digestTotals=d=>JSON.stringify([totals(d.transactions).income,totals(d.transactions).costs,totals(d.transactions).saved,d.transactions.length,d.accounts.map(a=>balance(d,a)).sort(),total(d.budgets,b=>budgetTotal(d,b.values)),total(d.allocations,a=>a.amount),total(d.debts,b=>debtLeft(d,b))])

