<template>
  <div>
    <a-button @click="beginCapture()">{{ i18n.add_qr }}</a-button>
    <a-button @click="showInfo('AddAccountPage')">
      {{ i18n.add_secret }}
    </a-button>
    <a-button-link href="import.html?QrImport">{{
      i18n.import_qr_images
    }}</a-button-link>
    <a-button-link href="import.html?TextImport">{{
      i18n.import_otp_urls
    }}</a-button-link>
  </div>
</template>
<script lang="ts">
import Vue from "vue";
import { startTabQrCapture } from "../../utils";
export default Vue.extend({
  methods: {
    showInfo(page: string) {
      if (this.$store.getters["accounts/currentlyEncrypted"]) {
        this.$store.commit("notification/alert", this.i18n.phrase_incorrect);
        return;
      }
      this.$store.commit("style/showInfo");
      this.$store.commit("currentView/changeView", page);
    },
    async beginCapture() {
      if (this.$store.getters["accounts/currentlyEncrypted"]) {
        this.$store.commit("notification/alert", this.i18n.phrase_incorrect);
        return;
      }

      await startTabQrCapture({
        onAlert: (msg) => this.$store.commit("notification/alert", msg),
        onConfirmLocalFile: () =>
          this.$store.dispatch(
            "notification/confirm",
            this.i18n.capture_local_file_failed
          ),
        unsupportedMessage:
          this.i18n.capture_unsupported_page || this.i18n.capture_failed,
        captureFailedMessage: this.i18n.capture_failed,
      });
    },
  },
});
</script>
