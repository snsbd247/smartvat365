/**
 * Download the tables shown on the page as a CSV file that Excel opens directly
 * (UTF-8 with BOM). Formatted money like "1,50,000.00" or "(1,955.00)" becomes a plain number.
 */
const NUM = /^\(?-?[\d,]+(\.\d+)?\)?$/;

function cellText(td) {
    // header cells use textContent so CSS uppercase does not leak into the file
    const t = (td.tagName === 'TH' ? td.textContent : td.innerText).replace(/[▸▾]/g, '').replace(/\s+/g, ' ').trim();
    if (NUM.test(t) && /\d/.test(t)) {
        const neg = t.startsWith('(') || t.startsWith('-');
        return (neg ? '-' : '') + t.replace(/[(),-]/g, '');
    }
    return t;
}

const quote = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function exportTables(filename, root = document.querySelector('main')) {
    const lines = [];
    root.querySelectorAll('table').forEach((table, ti) => {
        if (ti > 0) lines.push('');
        const carry = [];   // columns still covered by a rowSpan cell from a row above
        table.querySelectorAll('tr').forEach((tr) => {
            const row = [];
            let col = 0;
            const skipCovered = () => { while (carry[col] > 0) { carry[col]--; row.push(''); col++; } };
            tr.querySelectorAll('th, td').forEach((c) => {
                skipCovered();
                if (c.querySelector('input[type=checkbox]') && !c.innerText.trim()) return;  // selection boxes
                const input = c.querySelector('input:not([type=checkbox]), select');
                const onlyButtons = c.querySelector('button') && [...c.children].every((x) => x.tagName === 'BUTTON');
                row.push(onlyButtons ? '' : quote(input ? (input.value ?? '') : cellText(c)));
                const span = c.colSpan || 1;
                for (let i = 0; i < span; i++) {
                    if ((c.rowSpan || 1) > 1) carry[col] = c.rowSpan - 1;
                    if (i > 0) row.push('');
                    col++;
                }
            });
            skipCovered();
            while (row.length && row[row.length - 1] === '') row.pop();   // action columns
            if (row.length) lines.push(row.join(','));
        });
    });
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${filename.replace(/[^\w.-]+/g, '_')}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
