from pathlib import Path
import tempfile
import unittest
from bridge import Bridge
from learning import LearningStore
from store import Store
from sections import entry_kind
from excel_io import export_workbook,import_workbook


class SectionTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.home=Path(self.temp.name)
        self.b=Bridge(self.home)

    def tearDown(self):self.temp.cleanup()

    def test_existing_words_unassigned_and_core_records_unchanged(self):
        s=Store(self.b._db);s.save_word('apple','苹果');s.start_day();before=[dict(q) for q in s.questions()];s.close()
        s=LearningStore(self.b._db)
        self.assertTrue(all(w['sections']==[] for w in s.words()))
        self.assertEqual([dict(q) for q in s.questions()],before);s.close()

    def test_combined_filters_batch_and_transaction(self):
        a=self.b.call('save',{'word':'apple','meaning':'苹果','sections':['reading']})['data']
        b=self.b.call('save',{'word':'take care of','meaning':'照顾','sections':['reading','writing']})['data']
        self.assertEqual(len(self.b.call('words',{'section':'reading'})['data']),2)
        self.assertEqual([w['word'] for w in self.b.call('words',{'section':'writing','kind':'phrase','search':'care'})['data']],['take care of'])
        s=LearningStore(self.b._db)
        with self.assertRaises(ValueError):s.set_sections([a['id'],999999],['writing'])
        self.assertEqual(s.get_word(a['id'])['sections'],['reading'])
        s.set_sections([a['id'],b['id']],[]);s.close()
        self.assertEqual(len(self.b.call('words',{'section':'unassigned'})['data']),2)
        self.assertEqual(entry_kind('mother-in-law'),'word');self.assertEqual(entry_kind('in　terms of'),'phrase')

    def test_save_preserves_labels_and_backup_excel_roundtrip(self):
        s=LearningStore(self.b._db);i=s.save_word('write down','记下',sections=['writing'])
        s.save_word('write down','写下',ident=i)
        self.assertEqual(s.get_word(i)['sections'],['writing'])
        p=self.home/'words.xlsx';export_workbook(s,p)
        other=LearningStore(self.home/'other.db');import_workbook(other,p)
        self.assertEqual(other.find_word('write down')['sections'],['writing']);other.close()
        backup=self.home/'backup.db';s.backup(backup);s.set_sections([i],['reading']);s.restore(backup,self.home/'backups')
        self.assertEqual(s.get_word(i)['sections'],['writing']);s.close()

    def test_restore_core_backup_and_reject_invalid_labels(self):
        legacy=Store(self.home/'legacy.db');legacy.save_word('old','旧');legacy.close()
        s=LearningStore(self.b._db);s.restore(self.home/'legacy.db',self.home/'backups')
        self.assertEqual(s.find_word('old')['sections'],[])
        with self.assertRaises(ValueError):s.save_word('bad','错误',sections=['other'])
        self.assertIsNone(s.find_word('bad'));s.close()
