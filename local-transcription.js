const { Converter } = require('opencc-js');
const toSimplifiedChinese = Converter({ from: 't', to: 'cn' });

function normalizeText(rawText, language) {
  // Strip nested annotations from the inside out, including mixed-width brackets.
  let text = rawText;
  let previous;
  do {
    previous = text;
    text = text.replace(/\([^()\uFF08\uFF09]*\)|\uFF08[^()\uFF08\uFF09]*\uFF09/gu, '');
  } while (text !== previous);
  const hadAnnotation = text !== rawText;
  text = text.replace(/[ \t]{2,}/g, ' ').trim();
  if (hadAnnotation && /^[\p{P}\p{S}\s]*$/u.test(text)) return '';
  if (!text || /^(?:\s*\[BLANK_AUDIO\]\s*)+$/i.test(text)) return '';
  return language === 'zh' ? toSimplifiedChinese(text) : text;
}
module.exports = { normalizeText };
