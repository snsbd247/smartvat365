import { useEffect, useState } from 'react';
import QR from 'qrcode';

/** QR code image of a text (drawn in the browser, no outside service). */
export default function QrCode({ text, size = 84, className = '' }) {
    const [src, setSrc] = useState('');
    useEffect(() => {
        let live = true;
        QR.toDataURL(text, { margin: 0, width: size * 3, errorCorrectionLevel: 'M' }).then((d) => live && setSrc(d));
        return () => { live = false; };
    }, [text, size]);
    return src ? <img src={src} alt="QR code" width={size} height={size} className={className} style={{ width: size, height: size }} /> : null;
}

/** Public link that the QR code of a Mushak-6.3 invoice opens. */
export const verifyUrl = (v) => `${window.location.origin}/verify/invoice/${v.id}/${v.verify_code}`;
