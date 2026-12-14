/**
 * Detects if text is Right-to-Left (RTL) based on Unicode character ranges
 */
export const detectRTL = (text: string): boolean => {
  if (!text || text.length === 0) return false;
  for (const char of text) {
    if (/[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(char)) return true;
    if (/[a-zA-Z0-9]/.test(char)) return false;
  }
  return false;
};

/**
 * Detects the direction of a single line of text
 */
export const detectLineDirection = (line: string): 'ltr' | 'rtl' => {
  const trimmedLine = line.trim();
  if (!trimmedLine) return 'ltr';
  return detectRTL(trimmedLine) ? 'rtl' : 'ltr';
};
