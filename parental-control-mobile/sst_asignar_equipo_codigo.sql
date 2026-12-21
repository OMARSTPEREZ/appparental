BEGIN;

CREATE TABLE IF NOT EXISTS public.sst_catalogo_equipos_kibbo (
    equipo_id text PRIMARY KEY REFERENCES public.devices(id) ON DELETE CASCADE
);
ALTER TABLE public.sst_catalogo_equipos_kibbo ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sst_catalogo_equipos_kibbo FROM PUBLIC, anon, authenticated;

INSERT INTO public.sst_catalogo_equipos_kibbo (equipo_id)
SELECT equipo_id FROM public.sst_equipos_kibbo
ON CONFLICT DO NOTHING;

ALTER TABLE public.sst_codigos_proceso
    ADD COLUMN IF NOT EXISTS equipo_id text REFERENCES public.sst_catalogo_equipos_kibbo(equipo_id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS sst_codigo_reserva_equipo_idx
    ON public.sst_codigos_proceso(equipo_id) WHERE usado_en IS NULL;

CREATE OR REPLACE FUNCTION public.sst_equipos_disponibles()
RETURNS TABLE (equipo_id text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $sst$
BEGIN
    IF auth.uid() IS NULL OR auth.jwt()->'app_metadata'->'sst_admin' IS DISTINCT FROM 'true'::jsonb THEN
        RAISE EXCEPTION 'Solo SST puede consultar equipos.' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT e.equipo_id FROM public.sst_catalogo_equipos_kibbo e
    WHERE NOT EXISTS (SELECT 1 FROM public.sst_equipos_kibbo k WHERE k.equipo_id = e.equipo_id)
      AND NOT EXISTS (SELECT 1 FROM public.sst_codigos_proceso c WHERE c.equipo_id = e.equipo_id AND c.usado_en IS NULL)
    ORDER BY e.equipo_id;
END;
$sst$;

CREATE OR REPLACE FUNCTION public.sst_emitir_codigo_con_equipo(p_correo text, p_proceso text, p_equipo text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $sst$
DECLARE
    generado text;
BEGIN
    generado := public.sst_emitir_codigo_corto(p_correo, p_proceso);
    IF NOT EXISTS (SELECT 1 FROM public.sst_equipos_disponibles() WHERE equipo_id = p_equipo) THEN
        RAISE EXCEPTION 'El equipo no está disponible.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.sst_codigos_proceso SET equipo_id = p_equipo WHERE codigo_corto = generado;
    RETURN generado;
END;
$sst$;

CREATE OR REPLACE FUNCTION public.sst_asociar_equipo_reservado()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $sst$
BEGIN
    INSERT INTO public.sst_equipos_kibbo (instalacion, equipo_id)
    SELECT NEW.instalacion, c.equipo_id
    FROM public.sst_codigos_proceso c
    WHERE c.codigo = NEW.codigo AND c.equipo_id IS NOT NULL;
    RETURN NEW;
END;
$sst$;

DROP TRIGGER IF EXISTS sst_asociar_equipo_reservado ON public.sst_dispositivos;
CREATE TRIGGER sst_asociar_equipo_reservado
    AFTER INSERT ON public.sst_dispositivos FOR EACH ROW EXECUTE FUNCTION public.sst_asociar_equipo_reservado();

REVOKE ALL ON FUNCTION public.sst_equipos_disponibles(),
    public.sst_emitir_codigo_con_equipo(text,text,text), public.sst_asociar_equipo_reservado()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sst_equipos_disponibles(),
    public.sst_emitir_codigo_con_equipo(text,text,text) TO authenticated;

COMMIT;
