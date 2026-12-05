include $(TOPDIR)/rules.mk
include $(INCLUDE_DIR)/kernel.mk
PKG_NAME:=qmodem-t99-voltage
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only
include $(INCLUDE_DIR)/package.mk

define KernelPackage/qmodem-t99-voltage
  SUBMENU:=WWAN Support
  TITLE:=Experimental T99W640 PMIC voltage support
  DEPENDS:=+kmod-mhi-pci-generic +kmod-mhi-wwan-ctrl +kmod-mhi-wwan-mbim
  FILES:=$(PKG_BUILD_DIR)/mhi_t99_pci.ko $(PKG_BUILD_DIR)/mhi_t99_adb.ko
endef

define Build/Prepare
	mkdir -p $(PKG_BUILD_DIR)
	$(CP) ./src/* $(PKG_BUILD_DIR)/
endef

define Build/Compile
	$(KERNEL_MAKE) M=$(PKG_BUILD_DIR) modules
	$(TARGET_CC) $(TARGET_CFLAGS) $(TARGET_LDFLAGS) -o $(PKG_BUILD_DIR)/read-pmic $(PKG_BUILD_DIR)/read-pmic.c
endef

define KernelPackage/qmodem-t99-voltage/install
	$(INSTALL_DIR) $(1)/etc/init.d $(1)/usr/libexec
	$(INSTALL_BIN) ./bind-t99 $(1)/etc/init.d/qmodem-t99-voltage
	$(INSTALL_BIN) $(PKG_BUILD_DIR)/read-pmic $(1)/usr/libexec/qmodem-t99-pmic
endef

$(eval $(call KernelPackage,qmodem-t99-voltage))
