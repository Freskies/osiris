# PowerShell 7. Use a restored SQL Server database and a migrated local Compose database.
param(
	[Parameter(Mandatory)][string]$SourceDatabase,
	[Parameter(Mandatory)][ValidatePattern('^[a-zA-Z0-9_]+$')][string]$TargetDatabase,
	[switch]$TradeOnly,
	[string]$Server = '(localdb)\MSSQLLocalDB'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$connection = [System.Data.SqlClient.SqlConnectionStringBuilder]::new()
$connection['Data Source'] = $Server
$connection['Initial Catalog'] = $SourceDatabase
$connection['Integrated Security'] = $true
$connection['TrustServerCertificate'] = $true
$source = [System.Data.SqlClient.SqlConnection]::new($connection.ConnectionString)
$pgUser = (docker compose config --format json | ConvertFrom-Json).services.postgres.environment.POSTGRES_USER
if (!$pgUser)
{
	throw 'Compose PostgreSQL user missing'
}
$start = [Diagnostics.ProcessStartInfo]::new('docker')
foreach ($arg in @('compose', 'exec', '-T', 'postgres', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', $pgUser, '-d', $TargetDatabase))
{
	$start.ArgumentList.Add($arg)
}
$start.UseShellExecute = $false
$start.RedirectStandardInput = $true
$start.StandardInputEncoding = [Text.UTF8Encoding]::new($false)

function Copy-Catalog([string]$Table, [string]$Query)
{
	$command = $source.CreateCommand()
	$command.CommandText = $Query
	$command.CommandTimeout = 180
	$reader = $command.ExecuteReader()
	try
	{
		$writer.WriteLine("COPY $Table FROM STDIN;")
		$fields = [string[]]::new($reader.FieldCount)
		$count = 0
		while ( $reader.Read())
		{
			for ($i = 0; $i -lt $fields.Length; $i++) {
				$value = $reader.GetValue($i)
				if ($value -is [datetime])
				{
					$value = $value.ToString('yyyy-MM-dd')
				}
				$field = ([string]$value).Trim()
				$fields[$i] = if (!$field)
				{
					'\N'
				}
				else
				{
					$field.Replace('\', '\\').Replace("`t", '\t').Replace("`r", '\r').Replace("`n", '\n')
				}
			}
			$writer.WriteLine([string]::Join("`t", $fields))
			$count++
		}
		$writer.WriteLine('\.')
		Write-Host "$Table $count"
	}
	finally
	{
		$reader.Dispose();$command.Dispose()
	}
}

$source.Open()
$process = [Diagnostics.Process]::Start($start)
$writer = $process.StandardInput
try
{
	if ($TradeOnly)
	{
		$writer.WriteLine(@'
BEGIN;
SET LOCAL client_encoding='UTF8';
CREATE TEMP TABLE raw_licenses (LIKE trade_licenses);
CREATE TEMP TABLE raw_notes (LIKE export_notes);
'@)
		Copy-Catalog raw_licenses @'
SELECT lic_prot, concat(lic_prog COLLATE DATABASE_DEFAULT, ' - ', lic_tipo COLLATE DATABASE_DEFAULT,
	' - Scadenza ', convert(varchar(10),lic_scad,103))
FROM dbo.LICENZE
'@
		Copy-Catalog raw_notes @'
SELECT PRONOTEXPCON, CONNOTEXPCON, DOCRIFNOEXCO, NOTNOTEXPCON, NOT2NOTEXPCO
FROM dbo.NOTEEXPOCONT
'@
		$writer.WriteLine(@'
INSERT INTO trade_licenses SELECT * FROM raw_licenses ON CONFLICT (code) DO NOTHING;
INSERT INTO export_notes SELECT * FROM raw_notes ON CONFLICT (code) DO NOTHING;
COMMIT;
'@)
		$writer.Close()
		$process.WaitForExit()
		if ($process.ExitCode)
		{
			throw 'Trade Compliance import failed'
		}
		return
	}
	$writer.WriteLine(@'
BEGIN;
SET LOCAL client_encoding='UTF8';
LOCK TABLE countries, localities, materials, parties, projects, cost_centers IN EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (SELECT FROM countries c LEFT JOIN phone_regions p USING (code)
               WHERE c.name IS DISTINCT FROM p.initial_country) OR EXISTS (SELECT FROM localities)
       OR EXISTS (SELECT FROM materials) OR EXISTS (SELECT FROM parties)
       OR EXISTS (SELECT FROM projects) OR EXISTS (SELECT FROM cost_centers) THEN
        RAISE EXCEPTION 'Catalogs already populated';
    END IF;
END $$;
CREATE TEMP TABLE raw_countries(code text PRIMARY KEY, name text);
CREATE TEMP TABLE raw_places(id text PRIMARY KEY,name text,province text,postal text,country text);
CREATE TEMP TABLE raw_sites(id text,code text,label text,street text,postal text,province text,
    city text,phone text,main boolean,review boolean,original text);
'@)
	Copy-Catalog raw_countries "SELECT upper(naz_id),coalesce(nullif(naz_des,''),naz_id) FROM dbo.nazioni"
	$writer.WriteLine('INSERT INTO countries SELECT * FROM raw_countries ON CONFLICT (code) DO UPDATE SET name=excluded.name;')
	Copy-Catalog raw_places 'SELECT loc_id,loc_des,loc_pro,loc_cap,upper(loc_naz) FROM dbo.localita'
	Copy-Catalog raw_sites @'
SELECT concat('site-',SEDE),SEDE,DESCRIZISEDE,
    CASE WHEN SEDE='25' THEN 'Zona Industriale snc, Frazione Pile'
         ELSE ute_indi END,
    ute_cap,ute_prov,CASE WHEN SEDE='25' THEN 'L''AQUILA' ELSE upper(ute_loca) END,
    ute_tel,1,0,concat(ute_indi,' ',ute_cap,' ',ute_loca,' ',ute_prov) FROM dbo.sedi
UNION ALL
SELECT concat('address-',IDSEDEINDIRI),SEDEINDIRIZZ,concat(CHIASEDEINDI,' - ',DESCSEDEINDI),
    ute_indi,ute_cap,ute_prov,upper(ute_loca),ute_tel,0,
    CASE WHEN CHIASEDEINDI='Taleggio' THEN 1 ELSE 0 END,
    concat(ute_indi,' ',ute_cap,' ',ute_loca,' ',ute_prov) FROM dbo.sedi_indiri
'@
	$writer.WriteLine((Get-Content db/import-localities.sql -Raw))
	Copy-Catalog parties @'
SELECT sog_id,Sog_IDINTERNO,sog_nom,sog_nom1,cat_desc,sog_cfis,sog_piva,sog_eori,
    sog_ind,rif_ind2,rif_nciv,sog_comune,sog_cap,sog_prov,upper(sog_naz),sog_loc,
    sog_tel,sog_tel1,sog_email,sog_pec,sog_www,sog_datobs
FROM dbo.soggetti LEFT JOIN dbo.cat_sogetto ON cat_id=sog_tipo
'@
	Copy-Catalog party_addresses @'
SELECT sdes_id,sdes_sog,sdes_presso,sdes_presso1,sdes_ca,sdes_ind,rif_ind2,rif_nciv,
    rif_citt,sdes_cap,rif_prov,upper(sdes_naz),sdes_loca,tel_nume FROM dbo.sog_dest
'@
	Copy-Catalog customs_codes @'
SELECT mdo_codi,mdo_id,mdo_taric,coalesce(nullif(mdo_desc2,''),mdo_desc),mdo_desc,mdo_desc_eng,
    Mdo_note,abs(DEFAULTABMER),abs(OBSOLETABMER) FROM dbo.tabmercdog
'@
	Copy-Catalog service_nomenclature 'SELECT nom_cod,nom_id,nom_desc FROM dbo.tabnomencla'
	Copy-Catalog programs @'
SELECT pro_id,pro_codice,pro_desc,pro_ProfitC,pro_macro,pro_tipoPMG,pro_CodResp,pro_DescResp,pro_chiuso
FROM dbo.PROGRAMMI
'@
	Copy-Catalog projects @'
SELECT co_id,CO_CodiceCom,co_desc,co_num,co_idProg,co_ProfitC,co_macro,co_tipo_PMG,
    co_codResp,co_DescResp,co_chiuso,co_valdal,co_scad FROM dbo.commesse
'@
	Copy-Catalog 'project_cig_cup(project_id,cig,cup,legacy_pair_id)' @'
SELECT cc_idcom,cc_CIG,cc_CUP,IDCIGCUP FROM dbo.CIGCUP
UNION ALL
SELECT co_id,co_cig,co_cup,NULL FROM dbo.commesse WHERE co_cig IS NOT NULL OR co_cup IS NOT NULL
'@
	Copy-Catalog macro_cost_centers @'
SELECT ti_codice,ti_desc,ti_codResp,ti_DescResp,ti_chiuso,ti_cod1,ti_cod2 FROM dbo.SAPMACROCDC
'@
	Copy-Catalog cost_centers @'
SELECT ti_codice,ti_desc,ti_codResp,ti_DescResp,ti_chiuso,ti_tipoCdC,ti_tipoOBJ,ti_Reparto,
    ti_Plant,ti_codMC,ti_impexp FROM dbo.tabCentridicosto
'@
	$writer.WriteLine(@'
CREATE TEMP TABLE raw_materials (code text,legacy_id bigint,description text,source_unit text,
    material_group text,status text,print_flag text);
CREATE TEMP TABLE raw_units (code text,label text);
'@)
	Copy-Catalog raw_units 'SELECT um_id,um_des FROM dbo.unitam'
	Copy-Catalog raw_materials @'
SELECT sm_codice,IDSAPMATERIA,sm_descri,sm_um,sm_gm,sm_stato,sm_stampa FROM dbo.SAPMATERIALI
'@
	$writer.WriteLine(@'
CREATE TEMP TABLE unit_map AS
SELECT DISTINCT source_unit, CASE upper(source_unit)
    WHEN 'M2' THEN 'm²' WHEN 'M3' THEN 'm³' WHEN 'LT' THEN 'L'
    WHEN 'CM2' THEN 'cm²' WHEN 'DM2' THEN 'dm²' WHEN 'MM2' THEN 'mm²'
    ELSE coalesce(u.code,source_unit) END AS unit
FROM raw_materials LEFT JOIN material_units u ON lower(u.code)=lower(source_unit)
WHERE source_unit IS NOT NULL;
INSERT INTO material_units (code,label,position)
SELECT m.unit,coalesce(min(r.label),m.unit),
       (SELECT max(position) FROM material_units)+row_number() OVER (ORDER BY m.unit)
FROM unit_map m LEFT JOIN raw_units r ON lower(r.code)=lower(m.source_unit)
GROUP BY m.unit ON CONFLICT (code) DO NOTHING;
INSERT INTO materials
SELECT code,legacy_id,description,unit,source_unit,material_group,status,print_flag
FROM raw_materials LEFT JOIN unit_map USING(source_unit);
DO $$
BEGIN
    IF (SELECT count(*) FROM locality_aliases) <> (SELECT count(*) FROM raw_places)
       OR (SELECT count(*) FROM site_addresses WHERE is_primary AND NOT needs_review) <> 4
       OR (SELECT count(*) FROM materials) <> (SELECT count(*) FROM raw_materials) THEN
        RAISE EXCEPTION 'Catalog count mismatch';
    END IF;
END $$;
COMMIT;
'@)
}
finally
{
	$source.Dispose()
	try
	{
		$writer.Close()
	}
	catch [System.IO.IOException]
	{
		if (!$process.HasExited)
		{
			throw
		}
	}
	finally
	{
		$process.WaitForExit()
	}
}
if ($process.ExitCode)
{
	throw 'PostgreSQL import failed'
}
