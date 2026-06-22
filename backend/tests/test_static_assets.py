import unittest

from fastapi.testclient import TestClient

from app.main import app


class StaticAssetTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_avatar_videos_are_served(self):
        for filename in ("idle.mp4", "speaking.mp4"):
            with self.subTest(filename=filename):
                response = self.client.head(f"/assets/{filename}")

                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.headers["content-type"].startswith("video/"))
                self.assertGreater(int(response.headers["content-length"]), 0)


if __name__ == "__main__":
    unittest.main()
