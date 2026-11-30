import type { Metadata } from 'next';

import { Lock, Eye, FileText, ArrowLeft, CreditCard, ShieldCheck, Globe } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Aviso de Privacidad',
  description: 'Aviso de privacidad de Borarly Mayorista conforme a la LFPDPPP, incluyendo el tratamiento y transferencia segura de datos de pago mediante Openpay (Grupo BBVA).',
};

export default function PrivacidadPage() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-12">
      <div className="mb-8">
        <Link href="/">
          <Button variant="ghost" className="gap-2">
            <ArrowLeft className="w-4 h-4" /> Volver al Inicio
          </Button>
        </Link>
      </div>

      <div className="mb-8 font-bold text-primary">BORARLY</div>
      <h1 className="text-4xl font-extrabold tracking-tight mb-4">Aviso de Privacidad</h1>
      <p className="text-muted-foreground text-lg mb-8">
        En Borarly, respetamos tu privacidad y protegemos tus datos personales conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP) y su Reglamento.
      </p>

      <div className="space-y-10">
        <section>
          <div className="flex items-center gap-3 mb-4">
            <FileText className="w-6 h-6 text-primary" />
            <h2 className="text-2xl font-bold">1. Identidad y Domicilio del Responsable</h2>
          </div>
          <p className="text-muted-foreground leading-relaxed">
            <strong>Borarly Mayorista Tecnológico</strong>, con domicilio comercial en Calle 8 C por 21, No. 105, Fracc. San Ángel, Kanasín, Yucatán, México, C.P. 97370, correo electrónico <strong>ventas@borarly.com</strong> y teléfono <strong>+52 1 999 904 0931</strong>, es responsable de recabar sus datos personales, del uso que se le dé a los mismos y de su protección.
          </p>
        </section>

        <section>
          <div className="flex items-center gap-3 mb-4">
            <Eye className="w-6 h-6 text-primary" />
            <h2 className="text-2xl font-bold">2. Datos Personales Recabados y Finalidad del Tratamiento</h2>
          </div>
          <p className="text-muted-foreground">
            Para brindar nuestros servicios de comercio electrónico recabamos datos de identificación y contacto (nombre completo, correo electrónico, teléfono), domicilio de entrega, datos fiscales para facturación CFDI y datos técnicos del dispositivo/navegación necesarios para prevención de fraude. Sus datos serán utilizados para:
          </p>
          <ul className="list-disc list-inside mt-3 space-y-2 text-muted-foreground">
            <li>Procesar, validar, cobrar y dar seguimiento a sus pedidos de compra en <strong>borarly.com</strong>.</li>
            <li>Validar la identidad del tarjetahabiente y prevenir operaciones fraudulentas o no autorizadas.</li>
            <li>Realizar la emisión de comprobantes fiscales (CFDI) y gestionar entregas mediante paquetería.</li>
            <li>Brindar soporte técnico, garantías, devoluciones, aclaraciones y servicio post-venta.</li>
            <li>Enviar información sobre promociones o nuevos productos (finalidad secundaria; usted puede negarse en cualquier momento).</li>
          </ul>
        </section>

        <section className="bg-primary/5 p-8 rounded-3xl border border-primary/20">
          <div className="flex items-center gap-3 mb-4">
            <CreditCard className="w-6 h-6 text-primary" />
            <h2 className="text-2xl font-bold">3. Procesamiento de Pagos con Openpay (Grupo BBVA) y Transferencia de Datos</h2>
          </div>
          <p className="text-muted-foreground leading-relaxed">
            Los pagos realizados en <strong>borarly.com</strong> con tarjetas de crédito y débito (Visa, Mastercard, American Express y Carnet), así como pagos en efectivo en tiendas afiliadas (Red Paynet), son procesados a través de la pasarela de pagos <strong>Openpay (Openpay, S.A.P.I. de C.V., empresa de Grupo BBVA México)</strong>.
          </p>
          <ul className="list-disc list-inside mt-4 space-y-2 text-muted-foreground">
            <li>
              <strong>No almacenamiento de tarjetas (Cumplimiento PCI-DSS):</strong> Borarly <strong>no recopila, almacena ni tiene acceso</strong> a los números completos de tarjeta, fechas de vencimiento ni códigos de seguridad (CVV). Dichos datos son capturados y tokenizados directamente en el navegador del cliente hacia los servidores certificados de Openpay bajo estándares internacionales <strong>PCI-DSS</strong> y cifrado <strong>SSL/TLS de 256 bits</strong>.
            </li>
            <li>
              <strong>Prevención de fraude y 3D Secure:</strong> Para proteger al comprador y al comercio, al momento de pagar se genera un identificador técnico de sesión del dispositivo (<em>device session</em>) mediante las librerías oficiales de Openpay y las transacciones pueden ser validadas mediante el protocolo bancario <strong>3D Secure</strong>.
            </li>
            <li>
              <strong>Transferencia necesaria de datos:</strong> Para completar el cobro y la validación antifraude, transferimos de forma cifrada a Openpay únicamente los datos indispensables de la transacción (nombre, correo electrónico, teléfono, dirección, monto e identificador de pedido). Al realizar una compra, usted acepta el tratamiento de dichos datos por parte de Openpay conforme a su propio Aviso de Privacidad disponible en{' '}
              <a
                href="https://www.openpay.mx/aviso-de-privacidad"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline font-medium"
              >
                https://www.openpay.mx/aviso-de-privacidad
              </a>.
            </li>
          </ul>
        </section>

        <section>
          <div className="flex items-center gap-3 mb-4">
            <Lock className="w-6 h-6 text-primary" />
            <h2 className="text-2xl font-bold">4. Seguridad de la Información y Cookies</h2>
          </div>
          <p className="text-muted-foreground leading-relaxed">
            Implementamos medidas de seguridad administrativas, técnicas y físicas para proteger sus datos personales contra daño, pérdida, alteración, destrucción o el uso, acceso o tratamiento no autorizado. Nuestro sitio opera exclusivamente bajo protocolo seguro HTTPS con certificado SSL de 256 bits y utiliza cookies y tecnologías técnicas necesarias para el funcionamiento del carrito, la sesión del usuario y la validación antifraude de pagos.
          </p>
        </section>

        <section className="bg-muted/30 p-8 rounded-3xl border">
          <div className="flex items-center gap-3 mb-4">
            <ShieldCheck className="w-6 h-6 text-primary" />
            <h2 className="text-xl font-bold">5. Derechos ARCO y Revocación del Consentimiento</h2>
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Usted tiene derecho a <strong>Acceder, Rectificar, Cancelar u Oponerse (Derechos ARCO)</strong> al tratamiento de sus datos personales, así como a revocar el consentimiento otorgado. Para ejercer estos derechos, envíe una solicitud a nuestro departamento de datos personales al correo <strong>ventas@borarly.com</strong> indicando su nombre completo, el derecho que desea ejercer y un medio de contacto para respuesta (plazo máximo de atención: 20 días hábiles conforme a la LFPDPPP).
          </p>
        </section>

        <section>
          <div className="flex items-center gap-3 mb-3">
            <Globe className="w-5 h-5 text-primary" />
            <h2 className="text-xl font-bold">6. Cambios al Aviso de Privacidad</h2>
          </div>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Borarly se reserva el derecho de efectuar modificaciones o actualizaciones al presente Aviso de Privacidad para atender novedades legislativas, políticas internas o requerimientos de nuestras pasarelas de pago. Cualquier cambio estará siempre disponible en <strong>https://borarly.com/politicas/privacidad</strong>.
          </p>
        </section>
      </div>

      <footer className="mt-12 pt-8 border-t text-sm text-muted-foreground text-center">
        <p>Última actualización: Noviembre 2026</p>
        <p className="mt-2">&copy; {new Date().getFullYear()} Borarly Mayorista Tecnológico.</p>
      </footer>
    </div>
  );
}
