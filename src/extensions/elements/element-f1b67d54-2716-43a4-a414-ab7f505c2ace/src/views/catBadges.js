// The 12 County Data category badges from Alex's County Intelligence kit (badges.js), drawn at the tile's 19px size.
// Each call gets its own gradient ids so two badges on one page never share a definition.
let seq = 0;
export function categoryBadge(i) {
 const id='hhBadge'+i+'_'+(++seq), gold='url(#'+id+'g)',ice='url(#'+id+'b)',ink='#113254',white='#f5fbff',teal='#34d9b2'
 const p=(d,f=gold)=>'<path fill="'+f+'" d="'+d+'"/>'
 const l=(d,c=ink,w=1.6)=>'<path fill="none" stroke="'+c+'" stroke-width="'+w+'" d="'+d+'"/>'
 const c=(x,y,r,f)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'"/>'
 const house=p('M4 11V22H20V11L12 4Z',ice)+p('M.5 11 12 1l11.5 10-2 2L12 5 2.5 13Z')+p('M8 22v-8h5v8',ink)
 const paper=p('M3 1h12l5 5v17H3Z',ice)+p('M14 1v6h6','#6095c0')+l('M6 9h10M6 12h6M6 15h4')
 const seal=p('M13 17l-1 6 4-2 3 2 1-6')+c(17,16,5.5,ink)+c(17,16,4.6,gold)+l('m15 16 1.5 1.5 2.8-3.3',ink,1.3)
 const coin=c(16,15,7.5,ink)+c(16,15,6.7,gold)+l('M18 12h-3a1.5 1.5 0 000 3h2a1.5 1.5 0 010 3h-3m2-7v1m0 6v1',ink,1.4)
 const person=c(11,7,5.5,gold)+p('M1 22v-3q0-6 10-6t10 6v3Z',ice)+p('m8 13 3 4 3-4-3 9Z',ink)
 const icons=[
 house+c(17,17,6.7,ink)+c(17,17,5.8,'#ff835d')+l('M17 14v3m0 2.5v.1',white,2.2),
 paper+p('M5 1h7v5L8.5 4 5 6Z','#427ec1')+seal,
 p('M2 1h16v19l-4 2-4-2-4 2-4-2Z',ice)+l('M5 5h9M5 8h5M5 12h2')+coin,
 paper+p('M4 8 10 3l6 5v4H4Z',gold)+l('M8 11V8h3v3')+p('m10 21 1-5L21 6l3 3-10 11Z',ink)+p('m10 21 2-5 9-9 2.5 2.5-9 9Z'),
 p('M11 2Q12 0 13 2L23.5 20Q24 22 22 22H2Q0 22 .5 20Z')+p('M12 5 21 20H3Z','#e88823')+l('M12 9v5m0 3v.1',ink,2.8),
 house+l('M13 16v-3a4 4 0 018 0v3',ink,4.7)+l('M13 16v-3a4 4 0 018 0v3',white,2.2)+p('M10 14h13v9H10Z')+l('M16.5 17v3',ink,2.7),
 p('M3 3h18v20H3Z')+p('M5 5h14v16H5Z',ice)+p('M8 1h8v5H8Z','#508ab6')+l('M8 9h8')+c(16,16,7,ink)+c(16,16,6,teal)+l('m13 16 2 2 4-4',white,2),
 c(7.5,8,6.8,gold)+c(7.5,8,3,ink)+p('M10 13 13 10 23 20v3h-5v-3h-3v-3h-2Z')+l('M15 3h7v7m0-7-6 6',ice,2.4),
 l('M12 3v18M3 6h18M7 22h10',gold,2.2)+c(12,4,2.5,gold)+l('M1 15 5 6l4 9m6 0 4-9 4 9',white,1.3)+p('M0 14h10a5 4.5 0 01-10 0m14 0h10a5 4.5 0 01-10 0',ice),
 house+p('M7 12h9v10H7Z',ice)+l('m14 6-4 6 5 1-5 9',ink,2.4)+p('M18 14 24 23H12Z','#ffac46')+l('M18 18v2',ink),
 person+c(18,17,5.8,ink)+c(18,17,4.8,teal)+l('m15.5 17 2 2 3-4',white,1.8),
 p('M0 17 12 11l12 6-12 6Z',ice)+p('M0 14 12 8l12 6-12 6Z',ink)+p('M0 13 12 7l12 6-12 6Z',teal)+l('m3 12 6-6 4 3 7-7m-6 0h6v6',gold,2.7)
 ]
 return '<svg aria-hidden="true" viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round"><defs>'+[['g','#fff4ad','#ffc339','#e48a18'],['b','#fff','#cfedff','#70aeec']].map(([k,a,b,d])=>'<linearGradient id="'+id+k+'" x2="35%" y2="100%"><stop stop-color="'+a+'"/><stop offset=".6" stop-color="'+b+'"/><stop offset="1" stop-color="'+d+'"/></linearGradient>').join('')+'</defs>'+icons[i]+'</svg>'
}
