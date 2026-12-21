BEGIN;

ALTER TABLE public.sst_codigos_proceso
    ADD COLUMN IF NOT EXISTS codigo_corto text CHECK (codigo_corto ~ '^[0-9]{6}$');

CREATE UNIQUE INDEX IF NOT EXISTS sst_codigos_proceso_codigo_corto_uidx
    ON public.sst_codigos_proceso (codigo_corto);

CREATE OR REPLACE FUNCTION public.sst_emitir_codigo_corto(p_correo text, p_proceso text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $sst$
DECLARE
    referencia uuid;
    candidato text;
BEGIN
    referencia := public.sst_emitir_codigo(p_correo, p_proceso);
    FOR intento IN 1..32 LOOP
        candidato := lpad(floor(random() * 1000000)::integer::text, 6, '0');
        BEGIN
            UPDATE public.sst_codigos_proceso
            SET codigo_corto = candidato WHERE codigo = referencia;
            RETURN candidato;
        EXCEPTION WHEN unique_violation THEN
            CONTINUE;
        END;
    END LOOP;
    RAISE EXCEPTION 'No fue posible generar un código único. Intenta nuevamente.';
END;
$sst$;

CREATE OR REPLACE FUNCTION public.sst_vincular_codigo_corto(p_codigo text, p_instalacion uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $sst$
DECLARE
    referencia uuid;
BEGIN
    SELECT codigo INTO referencia
    FROM public.sst_codigos_proceso
    WHERE codigo_corto = p_codigo AND correo = lower(auth.jwt()->>'email');

    RETURN public.sst_vincular_dispositivo(referencia, p_instalacion);
END;
$sst$;

REVOKE ALL ON FUNCTION public.sst_emitir_codigo_corto(text,text),
    public.sst_vincular_codigo_corto(text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sst_emitir_codigo_corto(text,text),
    public.sst_vincular_codigo_corto(text,uuid) TO authenticated;

COMMIT;
