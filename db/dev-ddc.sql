-- Only for an isolated Playwright database after dev-rds.sql.
BEGIN;
INSERT INTO user_roles(username, role_code, is_responsible)
VALUES ('admin', 'urs', false);
INSERT INTO user_urs_sites(username, site_id, is_responsible)
VALUES ('admin', 'roma', true);
INSERT INTO rds_drafts(site_id, requester, updated_by, status, consolidated_at, body)
VALUES ('roma', 'admin', 'admin', 'Consolidata', now(), '{
	"kind":"Nazionale","recipient":"Cliente prova","notes":"Note di origine","reason":"C/TO VENDITA",
	"lines":[{"id":"m","code":"ABC","description":"Ricambio","quantity":"10","unit":"NR","unitWeight":"2","unitValue":"1"}],
	"boxes":[
		{"id":"a","boxId":"Esterno","mem":"M1","contents":{},"net":"9","gross":"10","tare":"1","length":"5","height":"5","width":"5"},
		{"id":"b","boxId":"Interno","parentId":"a","mem":"M2","contents":{"m":"4"},"net":"8","gross":"9","tare":"1","length":"4","height":"4","width":"4"},
		{"id":"c","boxId":"Altro","mem":"M3","contents":{"m":"6"},"net":"12"}
	]
}');
COMMIT;
