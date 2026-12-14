export function validMobile(value: string) {
  return (
    /^[6-9]\d{9}$/.test(value) &&
    !/(\d)\1{7}/.test(value) &&
    !/^(\d{1,2}|\d{5})\1+$/.test(value) &&
    !'01234567890123456789'.includes(value) &&
    !'98765432109876543210'.includes(value)
  );
}
