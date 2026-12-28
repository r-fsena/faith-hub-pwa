export const buyerCpfDigits = (value: string) => value.replace(/\D/g, '').slice(0, 11);

export function formatBuyerCpf(value: string) {
  return buyerCpfDigits(value).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}

export function validBuyerCpf(value: string) {
  const digits = value.replace(/[.\-\s]/g, '');
  if (!/^\d{11}$/.test(digits) || /^(.)\1{10}$/.test(digits)) return false;
  for (let size = 9; size < 11; size++) {
    let total = 0;
    for (let index = 0; index < size; index++) total += Number(digits[index]) * (size + 1 - index);
    const check = total * 10 % 11;
    if ((check === 10 ? 0 : check) !== Number(digits[size])) return false;
  }
  return true;
}
