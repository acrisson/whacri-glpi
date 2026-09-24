const padDatePart = (value: number) => String(value).padStart(2, '0');

export const getTodayInputDate = () => {
  const today = new Date();
  return `${today.getFullYear()}-${padDatePart(today.getMonth() + 1)}-${padDatePart(today.getDate())}`;
};

export const normalizeDateInputValue = (value: unknown) => {
  const raw = String(value ?? '').trim();

  if (!raw || ['null', 'undefined', 'nao informado', 'nao informada'].includes(raw.toLowerCase())) {
    return '';
  }

  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const brazilianMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (brazilianMatch) {
    return `${brazilianMatch[3]}-${brazilianMatch[2].padStart(2, '0')}-${brazilianMatch[1].padStart(2, '0')}`;
  }

  const parsedDate = new Date(raw);
  if (!Number.isNaN(parsedDate.getTime())) {
    return `${parsedDate.getFullYear()}-${padDatePart(parsedDate.getMonth() + 1)}-${padDatePart(parsedDate.getDate())}`;
  }

  return raw;
};
