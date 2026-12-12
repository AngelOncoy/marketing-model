import unittest

from marketing_model.validators import word_count


class WordCountTest(unittest.TestCase):
    def test_percent_with_space_is_one_word(self):
        self.assertEqual(word_count("15 % menos de agua"), 4)

    def test_percent_without_space(self):
        self.assertEqual(word_count("15% menos de agua"), 4)

    def test_plain_words(self):
        self.assertEqual(word_count("Con 2 meses de datos"), 5)


if __name__ == "__main__":
    unittest.main()
