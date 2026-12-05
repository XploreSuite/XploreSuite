# SPDX-License-Identifier: AGPL-3.0-only
"""Unit tests for the wanted-state logic of scripts/provision-dev.py (no server is contacted).
Run: python3 -I -m unittest discover -s tests -p 'test_provision_dev.py'"""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    "provision_dev", os.path.join(os.path.dirname(HERE), "scripts", "provision-dev.py"))
pd = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pd)

PUBLIC = "http://localhost:8080"
A_DIR = "/x/run/instance-a"


def web_app(app_id, client_id, prefixes=("/webmail", "/admin", "/account")):
    return {"id": app_id, "urlPrefix": {p: True for p in prefixes}, "oauthClientId": client_id,
            "resourceUrl": "embedded://xploresuite-web"}


class PlanApps(unittest.TestCase):
    def test_existing_web_app_is_updated_to_the_new_client_id(self):
        office = {"id": "o", "urlPrefix": {"/office": True}}
        create, update, destroy = pd.plan_apps([web_app("w", "bulwark-webmail"), office], A_DIR)
        self.assertEqual(create, {})
        self.assertEqual(destroy, [])
        self.assertEqual(update["w"]["oauthClientId"], "xploresuite-web")
        self.assertEqual(update["w"]["urlPrefix"], {"/webmail": True, "/admin": True, "/account": True})
        self.assertNotIn("oauthClientId", update["o"])

    def test_fresh_instance_creates_both_apps(self):
        create, update, destroy = pd.plan_apps([], A_DIR)
        self.assertEqual(set(create), {"webmail", "office"})
        self.assertEqual(create["webmail"]["oauthClientId"], "xploresuite-web")
        self.assertEqual((update, destroy), ({}, []))

    def test_separate_admin_app_of_earlier_builds_is_removed(self):
        old_admin = {"id": "adm", "urlPrefix": {"/admin": True, "/account": True}}
        _, update, destroy = pd.plan_apps([web_app("w", "bulwark-webmail", ("/webmail",)), old_admin], A_DIR)
        self.assertIn("w", update)
        self.assertEqual(destroy, ["adm"])

    def test_rerun_is_idempotent(self):
        create, update, destroy = pd.plan_apps([web_app("w", "xploresuite-web")], A_DIR)
        self.assertEqual(destroy, [])
        self.assertEqual(update["w"]["oauthClientId"], "xploresuite-web")
        self.assertEqual(list(create), ["office"])


class PlanClients(unittest.TestCase):
    def test_new_client_registered_old_one_kept(self):
        create, update, destroy = pd.plan_clients([{"id": "b", "clientId": "bulwark-webmail"}], PUBLIC)
        self.assertEqual(list(create.values())[0]["clientId"], "xploresuite-web")
        self.assertEqual(update, {})
        # bulwark-webmail stays registered: refresh tokens issued to it keep working (alias)
        self.assertEqual(destroy, [])
        client = list(create.values())[0]
        self.assertEqual(client["redirectUris"], {PUBLIC + "/webmail/oauth/callback": True})

    def test_existing_client_updated_and_legacy_clients_removed(self):
        clients = [{"id": "x", "clientId": "xploresuite-web"},
                   {"id": "b", "clientId": "bulwark-webmail"},
                   {"id": "d", "clientId": "http://localhost:8080/webmail/oauth/client.json"},
                   {"id": "a", "clientId": "xploresuite-admin"},
                   {"id": "m", "clientId": "bulwark-mobile"}]
        create, update, destroy = pd.plan_clients(clients, PUBLIC)
        self.assertEqual(create, {})
        self.assertEqual(list(update), ["x"])
        self.assertEqual(sorted(destroy), ["a", "d"])


if __name__ == "__main__":
    unittest.main()
