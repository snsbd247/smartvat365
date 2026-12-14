/**
 * Page orientation for printing. The default print page is A4 landscape; a named @page on a nested
 * .print-sheet.portrait is ignored by Chrome when the sheet sits inside a scroll wrapper, so just before
 * printing we set the page size from the sheet on screen: portrait forms print on A4 portrait.
 */
const style = document.createElement('style');
style.id = 'print-orientation';

function apply() {
    const portrait = document.querySelector('.print-sheet.portrait');
    const receipt = document.querySelector('.pos-receipt');
    style.textContent = receipt ? '' : portrait ? '@page { size: A4 portrait; margin: 10mm; }' : '';
    if (!style.isConnected) document.head.appendChild(style);
}

window.addEventListener('beforeprint', apply);
window.addEventListener('afterprint', () => { style.textContent = ''; });
// window.print() in some browsers fires beforeprint late; set it up front too
const print = window.print.bind(window);
window.print = () => { apply(); print(); };
