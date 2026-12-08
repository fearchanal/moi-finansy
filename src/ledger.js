import {uid,up,by,amount,today,autoMatch,check,cat,name,stat,totals,balance,plan,debtLeft,groups,breakdown,family,groupTotal,setPlan,months,goalSum,funds,events} from './engine.js'
export const types=['Дебетовая','Накопительная','Вклад','Наличные','Валютная','Кредитная','Инвестиционная']
export function account(d,x){let id=x.id||uid(),a={id,name:x.name,type:x.type,currency:x.currency||'RUB',rate:x.rate??null,note:x.note||'',include:!!x.include&&!x.saving&&!['Кредитная','Вклад','Инвестиционная'].includes(x.type),saving:!!x.saving&&x.type!=='Кредитная'}
 if(x.saving&&x.type==='Кредитная')throw Error('Кредитный лимит не является накоплением')
 up(d.accounts,a);if(x.value!=null)reconcileAccount(d,a.id,x.value,x.date||today(),'Начальный остаток');return id}
export function reconcileAccount(d,id,value,date,reason){
 let a=by(d.accounts,id);if(!a||!reason||date>today())throw Error('Укажите счёт, прошедшую дату и основание')
 const old=d.balances.filter(b=>b.account===id).at(-1)
 if(old&&old.date>date)throw Error('Есть более поздняя сверка')
 d.balances.push({id:uid(),account:id,value,date,reason,before:balance(d,a),at:new Date().toISOString()})
}
export function typed(x){
 let a={...x}
 if(['salary','other','refund','unsave','collect','borrow','interest'].includes(a.kind))a.value=Math.abs(x.value)
 else if(!['external','unknown'].includes(a.kind))a.value=-Math.abs(x.value)
 if(a.kind==='salary')a.cat='c6'
 if(a.kind==='other')a.cat='c7'
 if(a.kind==='card')a.cat='x7_0'
 if(a.kind==='unknown')a.cat='c44'
 if(['external','move','exchange','interest','cash','borrow'].includes(a.kind))a.cat=''
 if(['save','unsave'].includes(a.kind))a.cat='x6_3'
 if(['principal','lend','collect'].includes(a.kind)&&!a.cat)a.cat=a.kind==='principal'?'x7_1':a.kind==='lend'?'x7_3':'x7_4'
 return a
}
export function record(d,input,original){
 const id=original?.id||uid(),from=by(d.accounts,input.account),to=by(d.accounts,input.to)
 if(input.date>today()&&!input.historical)throw Error('Будущие суммы добавляйте через календарь')
 if(!from||!input.value)throw Error('Выберите счёт и ненулевую сумму')
 if(from.currency!=='RUB'&&!['exchange','external'].includes(input.kind))throw Error('Для валютных счетов доступны обмен и движение вне бюджета')
 if(['out','loan','refund'].includes(input.kind)&&(!input.cat||![1,2,3,4,5].includes(cat(d,input.cat)?.group)))throw Error('Выберите статью расходов')
 if(['move','exchange'].includes(input.kind)&&!to&&!original?.bank)throw Error('Нужен второй счёт')
 if(to&&to.currency!==from.currency&&(!input.toValue||input.kind!=='exchange'))throw Error('Укажите встречную сумму в режиме обмена')
 if(input.kind==='exchange'&&from.currency===to?.currency)throw Error('Валюты счетов должны отличаться')
 if(input.kind==='save'&&(from.saving||!to?.saving&&!original?.bank))throw Error('Выберите перевод с обычного на накопительный счёт')
 if(input.kind==='unsave'&&!from.saving&&!original?.bank)throw Error('Укажите накопительный счёт поступления')
 let t=typed({...original,...input,id,entered:original?.entered||new Date().toISOString(),manual:true,review:input.kind==='unknown',currency:from.currency})
 if(original?.bank){if(t.value!==original.value)throw Error('Направление движения не соответствует выписке');t.account=original.account;t.date=original.date;t.title=original.title}
 if(!['save','move','exchange','cash','card'].includes(t.kind))delete t.to
 if(t.kind!=='exchange')delete t.toValue
 if(t.kind!=='loan')delete t.principal
 if(!['loan','principal','card','borrow','lend','collect'].includes(t.kind))delete t.debt
 if(!['out'].includes(t.kind))d.splits=d.splits.filter(x=>x.tx!==id)
 if(original&&d.matches.some(m=>m.tx===id)&&[t.cat,t.date,t.value].join()!==[original.cat,original.date,original.value].join())throw Error('Сначала отвяжите платёж в календаре')
 up(d.transactions,t)
 if(t.debt&&debtLeft(d,by(d.debts,t.debt))<0)throw Error('Платёж превышает остаток долга')
 autoMatch(d,[t]);return t
}
export function split(d,t,parts){
 if(!parts.length||parts.some(x=>x.amount<=0||!x.cat||![1,2,3,4,5].includes(cat(d,x.cat)?.group))||parts.reduce((s,x)=>s+x.amount,0)!==-t.value)throw Error('Распределите всю сумму между статьями расходов')
 d.splits=d.splits.filter(p=>p.tx!==t.id);d.splits.push(...parts.map(p=>({...p,tx:t.id,id:uid()})))
 up(d.transactions,{...t,manual:true,review:false,kind:'out',cat:parts[0].cat})
}
export function mergeCats(d,from,to){
 if(!cat(d,to)||cat(d,to).archive||family(d,from).includes(to)||cat(d,from).group!==cat(d,to).group)throw Error('Выберите другую категорию той же группы вне этой ветки')
 for(let k of ['transactions','splits','events','rules','debts','goals'])for(let x of d[k])if(x.cat===from)x.cat=to
 for(let x of d.categories)if(x.parent===from)x.parent=to
 for(let k of ['budgets','limits'])for(let x of d[k])if(x.values[from]!=null){x.values[to]=(x.values[to]||0)+x.values[from];delete x.values[from]}
 Object.assign(cat(d,from),{archive:true,merged:to})
}
export function rollover(d,y){
 if(by(d.years,String(y)))throw Error('Год уже создавался')
 let proposal=months(y).map(m=>({id:m,values:{...plan(d,(y-1)+m.slice(4))}})); d.years.push({id:String(y),draft:proposal,at:today()})
}
export function closeMonth(d,m,verified){
 if(!verified||m>=today().slice(0,7)||by(d.closures,m))throw Error('Выберите завершившийся открытый месяц и подтвердите сверку')
 const t=totals(stat(d,m));if(t.pending.length)throw Error('Остались операции на проверке')
 if(!d.accounts.length||d.accounts.some(a=>balance(d,a)==null))throw Error('Нужна сверка остатков')
 if(!t.count&&!verified.empty)throw Error('Подтвердите отсутствие операций')
 d.closures.push({id:m,at:new Date().toISOString(),totals:t,plan:plan(d,m),limits:plan(d,m,true),checks:verified})
}
export function starter(d,p,{forecast,accounts,debts,goals,profile}){
 if(p.format!=='mf-start-1')throw Error('Это не файл начальной настройки')
 if(profile){if(p.rule&&!by(d.rules,p.rule.id))d.rules.push(p.rule);Object.assign(d.preferences[0],{name:p.name});d.strategies.push({...d.strategies[0],...p.strategy,period:'2026-12',at:new Date().toISOString(),id:uid()})}
 if(forecast)for(let ev of p.events){if(!by(d.events,ev.id))d.events.push({...ev,source:'Стартовый план'})}
 if(accounts)for(let a of p.accounts){if(!by(d.accounts,a.id))account(d,{...a,date:today()})}
 if(debts)for(let b of p.debts){if(!by(d.debts,b.id))d.debts.push({...b,asof:today()})}
 if(goals)for(let g of p.goals){if(!by(d.goals,g.id))d.goals.push({...g})}
 check(d)
}

