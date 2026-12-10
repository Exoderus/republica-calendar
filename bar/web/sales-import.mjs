// Provider-neutral CSV parser. No uploads, credentials or side effects.
export function parseCSV(text, delimiter=';') {
 if (![';',',','\t'].includes(delimiter)) throw Error('Unsupported delimiter');
 text=text.replace(/^\uFEFF/,''); let rows=[],row=[],field='',quoted=false,closed=false;
 const push=()=>{row.push(field);field='';closed=false};
 const end=()=>{push();if(row.some(x=>x.trim()!==''))rows.push(row);row=[]};
 for(let i=0;i<text.length;i++){const c=text[i];
 if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
 if(c===delimiter){push();continue}
 if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;end();continue}
 if(closed)throw Error('Unexpected character after quoted field');
 if(c==='"'){if(field.length)throw Error('Unexpected quote');quoted=true}else field+=c;
 }
 if(quoted)throw Error('Unclosed quote');if(field.length||row.length||closed)end();
 if(!rows.length)throw Error('Empty report');const width=rows[0].length;
 if(rows.some(r=>r.length!==width))throw Error('Inconsistent column count');
 return rows;
}
function decimal(s,places,separator){s=String(s).trim();const pattern=separator===','?/^-?\d+(,\d+)?$/:/^-?\d+(\.\d+)?$/;if(!pattern.test(s))throw Error('Invalid decimal: '+s);const normalized=s.replace(',','.');if((normalized.split('.')[1]||'').length>places)throw Error('Too many decimals');if(!Number.isFinite(Number(normalized)))throw Error('Invalid number');return normalized;}
function day(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number.isNaN(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw Error('Invalid date: '+s);return s}
export function normalizeSales(rows,columns,decimalSeparator=','){
 for(const k of ['day','code','quantity','gross'])if(!Number.isInteger(columns[k])||columns[k]<0||columns[k]>=rows[0].length)throw Error('Missing column: '+k);
 const mapped=Object.values(columns).filter(x=>x!==null&&x!==undefined);
 if(mapped.some(x=>!Number.isInteger(x)||x<0||x>=rows[0].length)||new Set(mapped).size!==mapped.length)throw Error('Invalid column mapping');
 return rows.slice(1).map((r,i)=>{const get=k=>columns[k]==null?'':r[columns[k]].trim();const code=get('code');if(!code)throw Error('Missing product code at row '+(i+2));return {row_no:i+2,business_day:day(get('day')),external_product_code:code,quantity:decimal(get('quantity'),6,decimalSeparator),gross_ron:decimal(get('gross'),2,decimalSeparator),vat_ron:get('vat')===''?null:decimal(get('vat'),2,decimalSeparator),classification:'unresolved',stock_effect:'review'}});
}
