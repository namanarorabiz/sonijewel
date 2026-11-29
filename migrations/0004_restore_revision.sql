CREATE TABLE business_revision(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL);
INSERT INTO business_revision VALUES(1,0);
CREATE TRIGGER revision_audit AFTER INSERT ON audit BEGIN
  UPDATE business_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_draft_insert AFTER INSERT ON drafts BEGIN
  UPDATE business_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_draft_update AFTER UPDATE ON drafts BEGIN
  UPDATE business_revision SET revision=revision+1 WHERE id=1;
END;
CREATE TRIGGER revision_draft_delete AFTER DELETE ON drafts BEGIN
  UPDATE business_revision SET revision=revision+1 WHERE id=1;
END;
