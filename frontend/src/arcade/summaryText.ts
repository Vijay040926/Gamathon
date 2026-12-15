export const countText=(n:number,singular:string,plural=singular+'s')=>n+' '+(Math.abs(n)===1?singular:plural)
